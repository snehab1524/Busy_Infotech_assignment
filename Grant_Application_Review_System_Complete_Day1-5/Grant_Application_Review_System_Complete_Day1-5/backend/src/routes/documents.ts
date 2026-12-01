import { randomUUID } from "crypto";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import multer from "multer";
import { Router } from "express";
import { prisma } from "../config/db";
import { env } from "../config/env";
import { authenticate, allowRoles } from "../middleware/auth";
import { HttpError } from "../utils/http-error";

const router = Router();
router.use(authenticate);
const uploadDirectory = path.resolve(process.cwd(), env.UPLOAD_DIR);
const acceptedTypes: Record<string, { mime: string; extension: string }> = {
  "application/pdf": { mime: "application/pdf", extension: ".pdf" },
  "image/png": { mime: "image/png", extension: ".png" },
  "image/jpeg": { mime: "image/jpeg", extension: ".jpg" }
};
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 },
  fileFilter: (_req, file, callback) => {
    if (!acceptedTypes[file.mimetype]) return callback(new HttpError(415, "Only PDF, PNG, and JPEG documents are accepted"));
    callback(null, true);
  }
});

function isValidSignature(file: Express.Multer.File): boolean {
  if (file.mimetype === "application/pdf") return file.buffer.subarray(0, 5).toString() === "%PDF-";
  if (file.mimetype === "image/png") return file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (file.mimetype === "image/jpeg") return file.buffer[0] === 255 && file.buffer[1] === 216 && file.buffer[2] === 255;
  return false;
}

async function assertCanAccess(applicationId: string, userId: string, role: string) {
  if (role !== "REVIEWER") return;
  const assignment = await prisma.reviewAssignment.findUnique({
    where: { applicationId_reviewerId: { applicationId, reviewerId: userId } },
    select: { status: true }
  });
  if (!assignment || assignment.status === "DECLINED") throw new HttpError(403, "Not authorized to access application documents");
}

router.get("/applications/:applicationId/documents", async (req, res) => {
  const application = await prisma.application.findUnique({ where: { id: req.params.applicationId }, select: { id: true } });
  if (!application) throw new HttpError(404, "Application not found");
  await assertCanAccess(application.id, req.user!.id, req.user!.role);
  const documents = await prisma.applicationDocument.findMany({
    where: { applicationId: application.id, removedAt: null },
    select: { id: true, originalName: true, contentType: true, sizeBytes: true, createdAt: true, uploadedBy: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" }
  });
  res.json(documents);
});

router.post("/applications/:applicationId/documents", allowRoles("ADMIN", "PROGRAM_OFFICER"), upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, "A document file is required");
  if (!isValidSignature(file)) throw new HttpError(415, "The file content does not match its declared type");
  const application = await prisma.application.findUnique({ where: { id: req.params.applicationId }, select: { id: true } });
  if (!application) throw new HttpError(404, "Application not found");
  const fileType = acceptedTypes[file.mimetype];
  const storedName = `${randomUUID()}${fileType.extension}`;
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(path.join(uploadDirectory, storedName), file.buffer, { flag: "wx", mode: 0o600 });
  try {
    const document = await prisma.$transaction(async tx => {
      const created = await tx.applicationDocument.create({
        data: {
          applicationId: application.id,
          uploadedById: req.user!.id,
          originalName: path.basename(file.originalname).slice(0, 255),
          storedName,
          contentType: fileType.mime,
          sizeBytes: file.size
        },
        select: { id: true, originalName: true, contentType: true, sizeBytes: true, createdAt: true }
      });
      await tx.timelineEvent.create({ data: { applicationId: application.id, actorId: req.user!.id, event: "DOCUMENT_UPLOADED", detail: created.originalName } });
      await tx.auditLog.create({ data: { actorId: req.user!.id, action: "DOCUMENT_UPLOADED", entityType: "ApplicationDocument", entityId: created.id, ipAddress: req.ip } });
      return created;
    });
    res.status(201).json(document);
  } catch (error) {
    await unlink(path.join(uploadDirectory, storedName));
    throw error;
  }
});

router.get("/:documentId/download", async (req, res) => {
  const document = await prisma.applicationDocument.findFirst({
    where: { id: req.params.documentId, removedAt: null },
    select: { applicationId: true, originalName: true, storedName: true, contentType: true }
  });
  if (!document) throw new HttpError(404, "Document not found");
  await assertCanAccess(document.applicationId, req.user!.id, req.user!.role);
  let contents: Buffer;
  try {
    contents = await readFile(path.join(uploadDirectory, document.storedName));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") throw new HttpError(404, "Document file is unavailable");
    throw error;
  }
  res.type(document.contentType).attachment(document.originalName).send(contents);
});

router.delete("/:documentId", allowRoles("ADMIN", "PROGRAM_OFFICER"), async (req, res) => {
  const document = await prisma.applicationDocument.findFirst({ where: { id: req.params.documentId, removedAt: null } });
  if (!document) throw new HttpError(404, "Document not found");
  await prisma.applicationDocument.update({ where: { id: document.id }, data: { removedAt: new Date() } });
  try {
    await unlink(path.join(uploadDirectory, document.storedName));
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
  await prisma.$transaction([
    prisma.timelineEvent.create({ data: { applicationId: document.applicationId, actorId: req.user!.id, event: "DOCUMENT_REMOVED", detail: document.originalName } }),
    prisma.auditLog.create({ data: { actorId: req.user!.id, action: "DOCUMENT_REMOVED", entityType: "ApplicationDocument", entityId: document.id, ipAddress: req.ip } })
  ]);
  res.status(204).send();
});

export default router;

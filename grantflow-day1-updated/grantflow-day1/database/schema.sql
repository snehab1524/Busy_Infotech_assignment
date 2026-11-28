-- GrantFlow initial schema (MySQL 8.0+)
-- Run this file in MySQL Workbench or with: mysql -u root -p < database/schema.sql

CREATE DATABASE IF NOT EXISTS grantflow
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;
USE grantflow;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('PROGRAM_OFFICER', 'REVIEWER') NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_active (role, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS funding_rounds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  description TEXT NULL,
  opens_on DATE NULL,
  closes_on DATE NULL,
  status ENUM('DRAFT', 'OPEN', 'CLOSED') NOT NULL DEFAULT 'DRAFT',
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_funding_round_name (name),
  CONSTRAINT fk_round_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_round_dates CHECK (opens_on IS NULL OR closes_on IS NULL OR closes_on >= opens_on)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_name VARCHAR(180) NOT NULL,
  contact_email VARCHAR(255) NOT NULL,
  funding_round_id BIGINT UNSIGNED NOT NULL,
  amount_requested DECIMAL(15,2) NOT NULL,
  submission_date DATE NOT NULL,
  owner_id BIGINT UNSIGNED NOT NULL,
  status ENUM('SUBMITTED', 'ASSIGNED', 'UNDER_REVIEW', 'DECIDED') NOT NULL DEFAULT 'SUBMITTED',
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_applications_round (funding_round_id),
  KEY idx_applications_owner (owner_id),
  KEY idx_applications_status (status),
  KEY idx_applications_submission_date (submission_date),
  KEY idx_applications_org_name (organization_name),
  CONSTRAINT fk_application_round FOREIGN KEY (funding_round_id) REFERENCES funding_rounds(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_application_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_application_amount CHECK (amount_requested >= 0),
  CONSTRAINT chk_application_archive CHECK ((is_archived = FALSE AND archived_at IS NULL) OR (is_archived = TRUE AND archived_at IS NOT NULL))
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS assignments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  reviewer_id BIGINT UNSIGNED NOT NULL,
  assigned_by BIGINT UNSIGNED NOT NULL,
  due_at DATETIME NOT NULL,
  removed_at DATETIME NULL,
  removed_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_assignments_reviewer_active (reviewer_id, removed_at, due_at),
  KEY idx_assignments_application (application_id),
  KEY idx_assignments_due (due_at, removed_at),
  CONSTRAINT fk_assignment_application FOREIGN KEY (application_id) REFERENCES applications(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_assignment_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_assignment_assigned_by FOREIGN KEY (assigned_by) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_assignment_removed_by FOREIGN KEY (removed_by) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS conflict_declarations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  reviewer_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  declared_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_conflict_application_reviewer (application_id, reviewer_id),
  CONSTRAINT fk_conflict_application FOREIGN KEY (application_id) REFERENCES applications(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_conflict_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reviews (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  assignment_id BIGINT UNSIGNED NOT NULL,
  impact_score TINYINT UNSIGNED NULL,
  feasibility_score TINYINT UNSIGNED NULL,
  budget_justification_score TINYINT UNSIGNED NULL,
  comments TEXT NULL,
  status ENUM('DRAFT', 'COMPLETED') NOT NULL DEFAULT 'DRAFT',
  completed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_review_assignment (assignment_id),
  CONSTRAINT fk_review_assignment FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_review_impact CHECK (impact_score IS NULL OR impact_score BETWEEN 1 AND 5),
  CONSTRAINT chk_review_feasibility CHECK (feasibility_score IS NULL OR feasibility_score BETWEEN 1 AND 5),
  CONSTRAINT chk_review_budget CHECK (budget_justification_score IS NULL OR budget_justification_score BETWEEN 1 AND 5),
  CONSTRAINT chk_completed_review_fields CHECK (
    (status = 'DRAFT' AND completed_at IS NULL) OR
    (status = 'COMPLETED' AND completed_at IS NOT NULL AND impact_score IS NOT NULL AND feasibility_score IS NOT NULL AND budget_justification_score IS NOT NULL AND comments IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS application_comments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  author_id BIGINT UNSIGNED NOT NULL,
  comment_text TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_comments_application_created (application_id, created_at),
  CONSTRAINT fk_comment_application FOREIGN KEY (application_id) REFERENCES applications(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_comment_author FOREIGN KEY (author_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NULL,
  action_type VARCHAR(60) NOT NULL,
  old_status VARCHAR(30) NULL,
  new_status VARCHAR(30) NULL,
  description VARCHAR(1000) NOT NULL,
  metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_application_created (application_id, created_at),
  KEY idx_activity_actor (actor_id),
  CONSTRAINT fk_activity_application FOREIGN KEY (application_id) REFERENCES applications(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_activity_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS funding_decisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  decided_by BIGINT UNSIGNED NOT NULL,
  outcome ENUM('APPROVED', 'REJECTED', 'WAITLISTED') NOT NULL,
  amount_awarded DECIMAL(15,2) NULL,
  decision_notes TEXT NULL,
  decided_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_decision_application (application_id),
  CONSTRAINT fk_decision_application FOREIGN KEY (application_id) REFERENCES applications(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_decision_officer FOREIGN KEY (decided_by) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT chk_awarded_amount CHECK (amount_awarded IS NULL OR amount_awarded >= 0),
  CONSTRAINT chk_approved_amount CHECK (outcome <> 'APPROVED' OR amount_awarded IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS alert_dismissals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  assignment_id BIGINT UNSIGNED NOT NULL,
  dismissed_by BIGINT UNSIGNED NOT NULL,
  due_at_when_dismissed DATETIME NOT NULL,
  dismissed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_alert_dismissal_cycle (assignment_id, due_at_when_dismissed),
  CONSTRAINT fk_alert_assignment FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_alert_dismissed_by FOREIGN KEY (dismissed_by) REFERENCES users(id) ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB;

-- Enforce append-only activity history at the database layer.
DELIMITER $$
CREATE TRIGGER trg_activity_logs_no_update
BEFORE UPDATE ON activity_logs
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Activity history is immutable and cannot be updated.';
END$$

CREATE TRIGGER trg_activity_logs_no_delete
BEFORE DELETE ON activity_logs
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Activity history is immutable and cannot be deleted.';
END$$

-- Once a review is completed, it cannot be edited or deleted.
CREATE TRIGGER trg_completed_review_no_update
BEFORE UPDATE ON reviews
FOR EACH ROW
BEGIN
  IF OLD.status = 'COMPLETED' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Completed reviews cannot be changed.';
  END IF;
END$$

CREATE TRIGGER trg_completed_review_no_delete
BEFORE DELETE ON reviews
FOR EACH ROW
BEGIN
  IF OLD.status = 'COMPLETED' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Completed reviews cannot be deleted.';
  END IF;
END$$
DELIMITER ;

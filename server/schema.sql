-- SmartFlow CRM Relational Database Schema (MySQL 8+ / TiDB Cloud compatible)
-- Run this file in your MySQL or TiDB database, or let server/db.js auto-create tables on startup.

CREATE TABLE IF NOT EXISTS workspaces (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(80) NOT NULL UNIQUE,
  industry VARCHAR(120) NOT NULL DEFAULT 'Digital Agency & Consulting',
  currency VARCHAR(16) NOT NULL DEFAULT 'USD',
  timezone VARCHAR(80) NOT NULL DEFAULT 'America/Los_Angeles',
  default_landing_view VARCHAR(40) NOT NULL DEFAULT 'dashboard',
  notify_overdue TINYINT(1) NOT NULL DEFAULT 1,
  notify_new_lead TINYINT(1) NOT NULL DEFAULT 1,
  notify_weekly_digest TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role_title VARCHAR(120) NOT NULL DEFAULT 'Founder & Account Lead',
  phone VARCHAR(40) NOT NULL DEFAULT '',
  token_version INT NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_users_workspace_id (workspace_id),
  CONSTRAINT fk_users_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT NOT NULL,
  owner_id INT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(40) NOT NULL DEFAULT '',
  company VARCHAR(140) NOT NULL,
  location VARCHAR(120) NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'Active',
  notes TEXT,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_customers_workspace_status_id (workspace_id, status, id),
  CONSTRAINT fk_customers_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_customers_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS leads (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT NOT NULL,
  owner_id INT NULL,
  name VARCHAR(120) NOT NULL,
  company VARCHAR(140) NOT NULL,
  email VARCHAR(160) NOT NULL,
  source VARCHAR(60) NOT NULL DEFAULT 'Website Form',
  estimated_value DECIMAL(12, 2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'New',
  notes TEXT,
  converted_customer_id INT NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_leads_workspace_status_id (workspace_id, status, id),
  CONSTRAINT fk_leads_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_leads_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_leads_converted_customer FOREIGN KEY (converted_customer_id) REFERENCES customers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS deals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT NOT NULL,
  owner_id INT NULL,
  customer_id INT NULL,
  lead_id INT NULL,
  customer_name VARCHAR(120) NOT NULL,
  company VARCHAR(140) NOT NULL,
  value DECIMAL(12, 2) NOT NULL DEFAULT 0,
  stage VARCHAR(32) NOT NULL DEFAULT 'New',
  probability INT NOT NULL DEFAULT 10,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_deals_workspace_stage_id (workspace_id, stage, id),
  CONSTRAINT fk_deals_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_deals_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_deals_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT fk_deals_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS follow_ups (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT NOT NULL,
  owner_id INT NULL,
  customer_id INT NULL,
  lead_id INT NULL,
  title VARCHAR(180) NOT NULL,
  contact_label VARCHAR(180) NOT NULL,
  due_label VARCHAR(100) NOT NULL,
  due_at VARCHAR(40) NULL,
  category VARCHAR(24) NOT NULL DEFAULT 'upcoming',
  notes TEXT,
  completed TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_follow_ups_workspace_completed_id (workspace_id, completed, id),
  INDEX idx_follow_ups_workspace_due_at (workspace_id, completed, due_at),
  CONSTRAINT fk_follow_ups_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_follow_ups_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_follow_ups_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT fk_follow_ups_lead FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS activities (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT NOT NULL,
  user_id INT NULL,
  type VARCHAR(32) NOT NULL DEFAULT 'general',
  title VARCHAR(200) NOT NULL,
  subtitle VARCHAR(220) NOT NULL DEFAULT '',
  related_customer_id INT NULL,
  related_lead_id INT NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_activities_workspace_created_id (workspace_id, created_at, id),
  INDEX idx_activities_workspace_customer (workspace_id, related_customer_id, id),
  INDEX idx_activities_workspace_lead (workspace_id, related_lead_id, id),
  CONSTRAINT fk_activities_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_activities_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_activities_customer FOREIGN KEY (related_customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT fk_activities_lead FOREIGN KEY (related_lead_id) REFERENCES leads(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS monthly_metrics (
  id INT AUTO_INCREMENT PRIMARY KEY,
  workspace_id INT NOT NULL,
  month_key VARCHAR(16) NOT NULL,
  month_label VARCHAR(16) NOT NULL,
  full_label VARCHAR(40) NOT NULL,
  new_leads INT NOT NULL DEFAULT 0,
  converted_leads INT NOT NULL DEFAULT 0,
  revenue DECIMAL(12, 2) NOT NULL DEFAULT 0,
  target_revenue DECIMAL(12, 2) NOT NULL DEFAULT 0,
  UNIQUE KEY uniq_workspace_month (workspace_id, month_key),
  CONSTRAINT fk_monthly_metrics_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

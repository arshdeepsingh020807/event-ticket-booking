resource "aws_db_subnet_group" "main" {
  name       = "${var.name}-db"
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_db_parameter_group" "mysql" {
  name   = "${var.name}-mysql84"
  family = "mysql8.4"
  # Connections are TLS-only; the API verifies the server against the RDS CA bundle.
  parameter {
    name  = "require_secure_transport"
    value = "1"
  }
  parameter {
    name  = "innodb_lock_wait_timeout"
    value = "5"
  }
}

# Single-AZ to fit the student budget: this is the one component without automatic failover (documented limitation).
resource "aws_db_instance" "main" {
  identifier                   = "${var.name}-db"
  engine                       = "mysql"
  engine_version               = "8.4"
  instance_class               = var.db_instance_class
  allocated_storage            = 20
  storage_type                 = "gp3"
  storage_encrypted            = true
  db_name                      = "houseful"
  username                     = "houseful"
  password                     = random_password.db.result
  db_subnet_group_name         = aws_db_subnet_group.main.name
  vpc_security_group_ids       = [aws_security_group.db.id]
  parameter_group_name         = aws_db_parameter_group.mysql.name
  publicly_accessible          = false
  multi_az                     = false
  backup_retention_period      = 1
  auto_minor_version_upgrade   = true
  copy_tags_to_snapshot        = true
  performance_insights_enabled = false
  deletion_protection          = false
  # Demo environment is destroyed after every session; a final snapshot would keep billing storage.
  skip_final_snapshot = true
  apply_immediately   = true
}

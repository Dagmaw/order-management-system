resource "aws_efs_file_system" "browser_session_keys" {
  encrypted = true

  tags = {
    Name        = "order-management-dev-browser-session-keys"
    Project     = "order-management-system"
    Environment = "dev"
    ManagedBy   = "Terraform"
  }
}

resource "aws_security_group" "browser_session_keys" {
  name        = "order-management-dev-browser-session-keys"
  description = "Allow Orders API tasks to reach browser-session key storage"
  vpc_id      = aws_vpc.main.id
}

resource "aws_vpc_security_group_ingress_rule" "browser_session_keys_from_api" {
  security_group_id            = aws_security_group.browser_session_keys.id
  referenced_security_group_id = aws_security_group.api.id
  ip_protocol                  = "tcp"
  from_port                    = 2049
  to_port                      = 2049
}

resource "aws_efs_mount_target" "browser_session_keys" {
  for_each = toset(["app_a", "app_b"])

  file_system_id  = aws_efs_file_system.browser_session_keys.id
  subnet_id       = aws_subnet.main[each.key].id
  security_groups = [aws_security_group.browser_session_keys.id]
}

resource "aws_vpc_security_group_egress_rule" "api_to_browser_session_keys" {
  security_group_id            = aws_security_group.api.id
  referenced_security_group_id = aws_security_group.browser_session_keys.id
  ip_protocol                  = "tcp"
  from_port                    = 2049
  to_port                      = 2049
}

resource "aws_efs_access_point" "browser_session_keys" {
  file_system_id = aws_efs_file_system.browser_session_keys.id

  posix_user {
    uid = 1654
    gid = 1654
  }

  root_directory {
    path = "/browser-session-keys"

    creation_info {
      owner_uid   = 1654
      owner_gid   = 1654
      permissions = "0700"
    }
  }

  tags = {
    Name        = "order-management-dev-browser-session-keys"
    Project     = "order-management-system"
    Environment = "dev"
    ManagedBy   = "Terraform"
  }
}
resource "aws_iam_role_policy" "api_browser_session_keys" {
  name = "browser-session-keys"
  role = aws_iam_role.api_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["elasticfilesystem:ClientMount", "elasticfilesystem:ClientWrite"]
      Resource = aws_efs_file_system.browser_session_keys.arn
      Condition = {
        StringEquals = {
          "elasticfilesystem:AccessPointArn" = aws_efs_access_point.browser_session_keys.arn
        }
      }
    }]
  })
}
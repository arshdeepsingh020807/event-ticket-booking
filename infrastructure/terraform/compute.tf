data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/${var.name}/api"
  retention_in_days = 7
}

resource "aws_launch_template" "api" {
  name                   = "${var.name}-api"
  image_id               = data.aws_ssm_parameter.al2023_arm64.insecure_value
  instance_type          = var.instance_type
  update_default_version = true
  vpc_security_group_ids = [aws_security_group.app.id]

  iam_instance_profile {
    arn = aws_iam_instance_profile.app.arn
  }
  # IMDSv2 only; hop limit 2 lets the container (one network hop further) reach the metadata service.
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
    http_endpoint               = "enabled"
  }
  monitoring {
    enabled = true
  }
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size           = 30
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }
  user_data = base64encode(templatefile("${path.module}/user-data.sh.tftpl", {
    region         = var.region
    name           = var.name
    repository     = aws_ecr_repository.api.repository_url
    registry       = split("/", aws_ecr_repository.api.repository_url)[0]
    log_group      = aws_cloudwatch_log_group.api.name
    db_host        = aws_db_instance.main.address
    db_pool_size   = var.db_pool_size
    hold_seconds   = var.hold_seconds
    sns_topic_arn  = aws_sns_topic.bookings.arn
    asg_name       = "${var.name}-api"
    alb_suffix     = aws_lb.api.arn_suffix
    tg_arn         = aws_lb_target_group.api.arn
    tg_suffix      = aws_lb_target_group.api.arn_suffix
    rds_identifier = aws_db_instance.main.identifier
  }))
  tag_specifications {
    resource_type = "instance"
    tags          = { Name = "${var.name}-api" }
  }
  tag_specifications {
    resource_type = "volume"
    tags          = { Name = "${var.name}-api" }
  }
}

resource "aws_autoscaling_group" "api" {
  name                      = "${var.name}-api"
  min_size                  = var.asg_min
  max_size                  = var.asg_max
  desired_capacity          = var.asg_desired
  vpc_zone_identifier       = aws_subnet.public[*].id
  target_group_arns         = [aws_lb_target_group.api.arn]
  health_check_type         = "ELB"
  health_check_grace_period = 180
  default_instance_warmup   = 180
  termination_policies      = ["OldestLaunchTemplate", "OldestInstance"]
  metrics_granularity       = "1Minute"
  enabled_metrics           = ["GroupInServiceInstances", "GroupDesiredCapacity", "GroupPendingInstances", "GroupTerminatingInstances", "GroupMinSize", "GroupMaxSize"]

  launch_template {
    id      = aws_launch_template.api.id
    version = aws_launch_template.api.latest_version
  }
  # Releases call StartInstanceRefresh; infrastructure changes to the template roll instances the same way.
  instance_refresh {
    strategy = "Rolling"
    preferences {
      min_healthy_percentage = 100
      max_healthy_percentage = 200
    }
  }
  tag {
    key                 = "Name"
    value               = "${var.name}-api"
    propagate_at_launch = true
  }
  lifecycle {
    # Scaling policies own desired capacity once the group exists.
    ignore_changes = [desired_capacity]
  }
}

# Target tracking scales out when either policy asks for more capacity and scales in only when both allow it.
resource "aws_autoscaling_policy" "cpu" {
  name                   = "${var.name}-cpu-target"
  autoscaling_group_name = aws_autoscaling_group.api.name
  policy_type            = "TargetTrackingScaling"
  target_tracking_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ASGAverageCPUUtilization"
    }
    target_value = var.cpu_target
  }
}

resource "aws_autoscaling_policy" "requests" {
  name                   = "${var.name}-requests-target"
  autoscaling_group_name = aws_autoscaling_group.api.name
  policy_type            = "TargetTrackingScaling"
  target_tracking_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ALBRequestCountPerTarget"
      resource_label         = "${aws_lb.api.arn_suffix}/${aws_lb_target_group.api.arn_suffix}"
    }
    target_value = var.requests_per_target
  }
}

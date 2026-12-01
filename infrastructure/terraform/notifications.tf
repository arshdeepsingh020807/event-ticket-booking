resource "aws_sns_topic" "bookings" {
  name              = "${var.name}-bookings"
  kms_master_key_id = "alias/aws/sns"
}

# Email subscriptions stay "pending confirmation" until the link in AWS's email is clicked.
resource "aws_sns_topic_subscription" "bookings_email" {
  topic_arn = aws_sns_topic.bookings.arn
  protocol  = "email"
  endpoint  = var.notification_email
}

resource "aws_sns_topic" "alerts" {
  name              = "${var.name}-alerts"
  kms_master_key_id = "alias/aws/sns"
}

resource "aws_sns_topic_subscription" "alerts_email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

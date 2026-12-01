#!/usr/bin/env bash
# Lists chargeable resources that might outlive "terraform destroy" (anything tagged Project=houseful,
# unattached volumes and addresses, manual snapshots, leftover log groups). It only reads; it never deletes.
set -uo pipefail
REGION="${AWS_REGION:-ap-south-1}"
echo "Region: $REGION"
echo "--- Resources still tagged Project=houseful"
aws resourcegroupstaggingapi get-resources --region "$REGION" --tag-filters Key=Project,Values=houseful \
  --query 'ResourceTagMappingList[].ResourceARN' --output text | tr '\t' '\n' | sed '/^$/d' || true
echo "--- Unattached EBS volumes"
aws ec2 describe-volumes --region "$REGION" --filters Name=status,Values=available --query 'Volumes[].[VolumeId,Size]' --output text
echo "--- Elastic IPs not associated"
aws ec2 describe-addresses --region "$REGION" --query 'Addresses[?AssociationId==null].PublicIp' --output text
echo "--- Manual RDS snapshots"
aws rds describe-db-snapshots --region "$REGION" --snapshot-type manual --query 'DBSnapshots[].DBSnapshotIdentifier' --output text
echo "--- Load balancers"
aws elbv2 describe-load-balancers --region "$REGION" --query 'LoadBalancers[].LoadBalancerName' --output text
echo "--- RDS instances"
aws rds describe-db-instances --region "$REGION" --query 'DBInstances[].DBInstanceIdentifier' --output text
echo "--- Log groups named /houseful"
aws logs describe-log-groups --region "$REGION" --log-group-name-prefix /houseful --query 'logGroups[].logGroupName' --output text
echo "Empty sections mean nothing is left to bill."

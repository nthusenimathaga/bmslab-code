#!/usr/bin/env bash
# Create the four beta servers on AWS and write what Ansible and the prod overlay need to
# know about them. This is the only AWS-specific file: everything after it is the same on
# HostAfrica. Safe to run again: it only creates what is missing.
#
#   deploy/servers/aws.sh         create the servers, open SSH to this machine for setup
#   deploy/servers/aws.sh lock    close that SSH door once the admin tunnel works
set -euo pipefail
cd "$(dirname "$0")/../.."
export AWS_PROFILE="${AWS_PROFILE:-bmslab}" AWS_REGION="${AWS_REGION:-af-south-1}" AWS_PAGER=""
ZONE="${AWS_REGION}a"
KEY_NAME=bmslab-admin
PUBKEY="${SSH_PUBKEY:-$HOME/.ssh/id_ed25519.pub}"
INVENTORY=deploy/ansible/inventory/aws.yml
SERVERS_ENV=deploy/overlays/prod/servers.env
ADMIN_WG_PORT=51900
# The admin machine's address, allowed in over SSH only until `lock`.
SETUP_IP="$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')"

# name, type, disk in GB, open to the public
NODES="platform t3.medium 40 yes
runtime t3.small 40 yes
data t3.small 80 no
sandbox c7i.xlarge 100 no"

aws_() { aws --output text "$@"; }
tagged() { echo "ResourceType=$1,Tags=[{Key=Name,Value=$2},{Key=Project,Value=bmslab}]"; }
# Adding a rule that is already there is not an error here.
allow() { aws ec2 authorize-security-group-ingress "$@" >/dev/null 2>&1 || true; }

group() {
  local name=$1 about=$2 id
  id=$(aws_ ec2 describe-security-groups --filters "Name=group-name,Values=$name" "Name=vpc-id,Values=$VPC" --query 'SecurityGroups[0].GroupId')
  if [ "$id" = None ]; then
    id=$(aws_ ec2 create-security-group --group-name "$name" --description "$about" --vpc-id "$VPC" \
      --tag-specifications "$(tagged security-group "$name")" --query GroupId)
  fi
  echo "$id"
}

if [ "${1:-}" = lock ]; then
  VPC=$(aws_ ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId')
  ADMIN=$(group bmslab-admin "BMS Lab: admin tunnel")
  for rule in $(aws_ ec2 describe-security-group-rules --filters "Name=group-id,Values=$ADMIN" \
    --query 'SecurityGroupRules[?FromPort==`22` && !IsEgress].SecurityGroupRuleId'); do
    aws ec2 revoke-security-group-ingress --group-id "$ADMIN" --security-group-rule-ids "$rule" >/dev/null
  done
  echo "SSH from outside is closed. Reach the servers through the admin tunnel."
  exit 0
fi

echo "==> network"
if [ "$(aws_ ec2 describe-key-pairs --filters "Name=key-name,Values=$KEY_NAME" --query 'length(KeyPairs)')" = 0 ]; then
  aws ec2 import-key-pair --key-name "$KEY_NAME" --public-key-material "fileb://$PUBKEY" >/dev/null
fi
VPC=$(aws_ ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId')
SUBNET=$(aws_ ec2 describe-subnets --filters "Name=vpc-id,Values=$VPC" "Name=availability-zone,Values=$ZONE" --query 'Subnets[0].SubnetId')
NODES_SG=$(group bmslab-nodes "BMS Lab: traffic between the four nodes")
PUBLIC_SG=$(group bmslab-public "BMS Lab: web traffic to the public nodes")
ADMIN_SG=$(group bmslab-admin "BMS Lab: admin tunnel")
allow --group-id "$PUBLIC_SG" --protocol tcp --port 80 --cidr 0.0.0.0/0
allow --group-id "$PUBLIC_SG" --protocol tcp --port 443 --cidr 0.0.0.0/0
allow --group-id "$PUBLIC_SG" --protocol udp --port 443 --cidr 0.0.0.0/0
allow --group-id "$ADMIN_SG" --protocol udp --port "$ADMIN_WG_PORT" --cidr 0.0.0.0/0
allow --group-id "$ADMIN_SG" --protocol tcp --port 22 --cidr "$SETUP_IP/32"
# Inside AWS the nodes reach each other by their private addresses; SSH hops on from the
# platform node the same way.
allow --group-id "$NODES_SG" --protocol all --source-group "$NODES_SG"

AMI=$(aws_ ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id --query Parameter.Value)

# macOS ships bash 3.2, so each node's addresses are kept as PUBLIC_<name> and PRIVATE_<name>.
public_ip() { eval "echo \$PUBLIC_$1"; }
private_ip() { eval "echo \$PRIVATE_$1"; }
while read -r name type disk public; do
  echo "==> $name ($type)"
  id=$(aws_ ec2 describe-instances --filters "Name=tag:Name,Values=bmslab-$name" "Name=instance-state-name,Values=pending,running,stopping,stopped" \
    --query 'Reservations[0].Instances[0].InstanceId')
  if [ "$id" = None ]; then
    groups="$NODES_SG"
    [ "$public" = yes ] && groups="$groups $PUBLIC_SG"
    [ "$name" = platform ] && groups="$groups $ADMIN_SG"
    # shellcheck disable=SC2086
    id=$(aws_ ec2 run-instances --image-id "$AMI" --instance-type "$type" --key-name "$KEY_NAME" \
      --subnet-id "$SUBNET" --security-group-ids $groups \
      --block-device-mappings "DeviceName=/dev/sda1,Ebs={VolumeSize=$disk,VolumeType=gp3,Encrypted=true}" \
      --metadata-options HttpTokens=required,HttpPutResponseHopLimit=1 \
      --tag-specifications "$(tagged instance "bmslab-$name")" "$(tagged volume "bmslab-$name")" \
      --query 'Instances[0].InstanceId')
  fi
  aws ec2 wait instance-running --instance-ids "$id"

  alloc=$(aws_ ec2 describe-addresses --filters "Name=tag:Name,Values=bmslab-$name" --query 'Addresses[0].AllocationId')
  if [ "$alloc" = None ]; then
    alloc=$(aws_ ec2 allocate-address --domain vpc --tag-specifications "$(tagged elastic-ip "bmslab-$name")" --query AllocationId)
  fi
  aws ec2 associate-address --instance-id "$id" --allocation-id "$alloc" >/dev/null
  printf -v "PUBLIC_$name" '%s' "$(aws_ ec2 describe-addresses --allocation-ids "$alloc" --query 'Addresses[0].PublicIp')"
  printf -v "PRIVATE_$name" '%s' "$(aws_ ec2 describe-instances --instance-ids "$id" --query 'Reservations[0].Instances[0].PrivateIpAddress')"
done <<< "$NODES"

# WireGuard between the nodes arrives from their public addresses.
for name in platform runtime data sandbox; do
  allow --group-id "$NODES_SG" --protocol all --cidr "$(public_ip "$name")/32"
done

echo "==> $INVENTORY"
mkdir -p "$(dirname "$INVENTORY")"
{
  echo "# Written by deploy/servers/aws.sh. public_ip is the node's Elastic IP, private_ip its address"
  echo "# inside AWS."
  echo "all:"
  echo "  vars:"
  echo "    provider: aws"
  echo "    ansible_user: ubuntu"
  echo "  children:"
  for name in platform runtime data sandbox; do
    echo "    $name:"
    echo "      hosts:"
    echo "        $name: { public_ip: $(public_ip "$name"), private_ip: $(private_ip "$name") }"
  done
} > "$INVENTORY"

echo "==> $SERVERS_ENV"
{
  echo "# Written by deploy/servers/aws.sh. Bare client domains point their A record here."
  echo "EDGE_IP=$PUBLIC_runtime"
} > "$SERVERS_ENV"

echo
echo "Servers are up: platform $PUBLIC_platform, runtime $PUBLIC_runtime."
echo "Point the domains at them: deploy/servers/cloudflare.sh records"
echo "SSH is open to $SETUP_IP until 'deploy/servers/aws.sh lock'."

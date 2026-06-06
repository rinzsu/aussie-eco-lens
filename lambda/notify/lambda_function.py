"""
ecolens-notify-subscribe — SNS email subscription Lambda (P4-03).

Handles two routes via API Gateway:
  POST   /notifications/subscribe   — subscribe email to per-species SNS topics
  DELETE /notifications/unsubscribe — remove an SNS subscription by ARN

Environment variables:
  (none required — boto3 uses the Lambda execution role)
"""

import json
import re
import boto3


REGION = 'ap-southeast-2'
sns = boto3.client('sns', region_name=REGION)


def topic_name(tag):
    """Convert a species tag to a valid SNS topic name."""
    safe = re.sub(r'[^a-zA-Z0-9-_]', '-', tag.lower().strip())
    safe = re.sub(r'-+', '-', safe).strip('-')
    return f'ecolens-species-{safe}'


def get_or_create_topic(tag):
    """Create the SNS topic if it doesn't exist, or return the existing ARN."""
    resp = sns.create_topic(Name=topic_name(tag))
    return resp['TopicArn']


def handle_subscribe(event):
    try:
        body = json.loads(event.get('body') or '{}')
    except (json.JSONDecodeError, TypeError):
        return resp(400, {'error': 'Invalid JSON body'})

    email = (body.get('email') or '').strip()
    tags = body.get('tags', [])

    if not email:
        return resp(400, {'error': 'email is required'})
    if not re.match(r'^[^\s@]+@[^\s@]+\.[^\s@]+$', email):
        return resp(400, {'error': 'Invalid email address'})
    if not isinstance(tags, list) or not tags:
        return resp(400, {'error': 'tags must be a non-empty array'})

    # Use tags as-is (already canonical common names from the UI dropdown)
    tags = [t.strip().lower() for t in tags if t.strip()]
    if not tags:
        return resp(400, {'error': 'No valid tags provided'})

    subscription_arns = {}
    errors = {}
    for tag in tags:
        try:
            topic_arn = get_or_create_topic(tag)
            sub = sns.subscribe(
                TopicArn=topic_arn,
                Protocol='email',
                Endpoint=email,
                ReturnSubscriptionArn=True,
            )
            subscription_arns[tag] = sub['SubscriptionArn']
            print(f'subscribed {email} to {topic_arn}: {sub["SubscriptionArn"]}')
        except Exception as err:
            print(f'subscribe failed for tag {tag}:', str(err))
            errors[tag] = str(err)

    if errors and not subscription_arns:
        return resp(500, {'error': 'Subscription failed', 'details': errors})

    return resp(200, {'subscriptionArns': subscription_arns, 'errors': errors})


def handle_unsubscribe(event):
    try:
        body = json.loads(event.get('body') or '{}')
    except (json.JSONDecodeError, TypeError):
        return resp(400, {'error': 'Invalid JSON body'})

    subscription_arn = (body.get('subscriptionArn') or '').strip()
    if not subscription_arn:
        return resp(400, {'error': 'subscriptionArn is required'})

    try:
        sns.unsubscribe(SubscriptionArn=subscription_arn)
        print('unsubscribed:', subscription_arn)
    except Exception as err:
        print('unsubscribe failed:', str(err))
        return resp(500, {'error': str(err)})

    return resp(200, {'message': 'Unsubscribed successfully'})


def lambda_handler(event, context):
    method = (
        event.get('httpMethod')
        or event.get('requestContext', {}).get('http', {}).get('method', '')
    ).upper()

    if method == 'POST':
        return handle_subscribe(event)
    if method == 'DELETE':
        return handle_unsubscribe(event)
    return resp(405, {'error': 'Method not allowed'})


def resp(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
        },
        'body': json.dumps(body),
    }

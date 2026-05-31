import json                                                                                    
import boto3    
import os
import hashlib
from datetime import datetime, timedelta, timezone                                             
from google.cloud import firestore
from google.oauth2 import service_account                                                      
                  
# ── Firestore client ──────────────────────────────────────────────                           
def get_firestore_client():
    creds_json = json.loads(os.environ['FIRESTORE_CREDENTIALS'])                               
    credentials = service_account.Credentials.from_service_account_info(creds_json)            
    return firestore.Client(project=os.environ['GCP_PROJECT_ID'], credentials=credentials)     
                                                                                                
# ── S3 client ─────────────────────────────────────────────────────                           
s3 = boto3.client('s3', region_name='ap-southeast-2')
BUCKET = os.environ['S3_BUCKET']  # ecolens-uploads                                            
                                                                                                
ALLOWED_TYPES = {
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',                                      
    'video/mp4', 'video/quicktime', 'video/x-msvideo'                                          
}
MAX_SIZE = 200 * 1024 * 1024  # 200 MB                                                         
                                                                                                
def lambda_handler(event, context):
    # ── CORS preflight ────────────────────────────────────────────                           
    if event.get('httpMethod') == 'OPTIONS':                                                   
        return cors_response(200, {})                                                          
                                                                                                
    try:                                                                                       
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:                                                               
        return cors_response(400, {'error': 'Invalid JSON body'})
                                                                                                
    checksum    = body.get('checksum', '').strip()
    filename    = body.get('filename', '').strip()                                             
    content_type = body.get('contentType', '').strip()                                         
  
    # ── Validate ──────────────────────────────────────────────────                           
    if not checksum or not filename or not content_type:
        return cors_response(400, {'error': 'checksum, filename, and contentType are           
required'})
                                                                                                
    if content_type not in ALLOWED_TYPES:                                                      
        return cors_response(400, {'error': f'Unsupported file type: {content_type}'})
                                                                                                
    # ── Duplicate check via Firestore ─────────────────────────────                           
    db = get_firestore_client()
    docs = db.collection('files').where('checksum', '==', checksum).limit(1).get()             
                                                                                                
    if docs:
        existing = docs[0].to_dict()                                                           
        return cors_response(409, {'existingUrl': existing.get('fileUrl')})                    
  
    # ── Generate presigned PUT URL ────────────────────────────────                           
    s3_key = f"uploads/{checksum}/{filename}"
    file_url = f"https://{BUCKET}.s3.ap-southeast-2.amazonaws.com/{s3_key}"                    
                                                                                                
    presigned_url = s3.generate_presigned_url(
        'put_object',                                                                          
        Params={
            'Bucket': BUCKET,                                                                  
            'Key': s3_key,
            'ContentType': content_type,                                                       
        },      
        ExpiresIn=300  # 5 minutes
    )                                                                                          
  
    # ── Store pending record in Firestore ─────────────────────────                           
    db.collection('files').document(checksum).set({
        'checksum': checksum,                                                                  
        'filename': filename,
        'contentType': content_type,
        'fileUrl': file_url,                                                                   
        's3Key': s3_key,
        'status': 'pending',                                                                   
        'uploadedAt': datetime.now(timezone.utc).isoformat(),
    })                                                                                         
  
    return cors_response(200, {                                                                
        'presignedUrl': presigned_url,
        'fileUrl': file_url,
        's3Key': s3_key,
    })                                                                                         
  
                                                                                                
def cors_response(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Access-Control-Allow-Origin': '*',                                                
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'POST,OPTIONS',                                    
            'Content-Type': 'application/json',                                                
        },
        'body': json.dumps(body),                                                              
    }                             
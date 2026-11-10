import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

export function createStorage(cfg: {
  S3_ENDPOINT: string
  S3_REGION: string
  S3_ACCESS_KEY_ID: string
  S3_SECRET_ACCESS_KEY: string
}) {
  return new S3Client({
    endpoint: cfg.S3_ENDPOINT,
    region: cfg.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: cfg.S3_ACCESS_KEY_ID, secretAccessKey: cfg.S3_SECRET_ACCESS_KEY },
  })
}

/** Write one object, read it back and remove it. */
export async function storageRoundTrip(s3: S3Client, bucket: string) {
  const key = `health/${crypto.randomUUID()}`
  const body = new Date().toISOString()
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body }))
  const got = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  const text = await got.Body?.transformToString()
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
  if (text !== body) throw new Error('object read back does not match what was written')
}

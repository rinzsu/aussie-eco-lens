# ecolens-ml — AussieEcoLense inference (assignment §4.1 + §4.2)

**Container only**, Python **3.12** (megadetector). Other Lambdas stay Python 3.14 zip.

## Pipeline

1. **MegaDetector** (`mdv5a.pt`) — animal detections only (category `"1"`)
2. Crop bounding boxes
3. **SpeciesNet** (`model.pt`) — classify each crop
4. Videos: **1 frame/sec** via OpenCV, same image pipeline, aggregate tag counts

## S3 models

```text
s3://ecolens-upload/models/mdv5a.pt
s3://ecolens-upload/models/model.pt
```

## Environment variables

| Variable | Example |
|---|---|
| `LAMBDA_MODEL_PATH` | `s3://ecolens-upload/models/model.pt` |
| `LAMBDA_MD_MODEL_PATH` | `s3://ecolens-upload/models/mdv5a.pt` |
| `MD_CONF_THRESH` | `0.05` |
| `SPECIES_CONF_THRESH` | `0.25` |
| `S3_BUCKET` | `ecolens-upload` |

## API

**Tagging / search-by-file:**

```json
{"action": "tag", "bucket": "ecolens-upload", "key": "uploads/{checksum}/photo.jpg"}
```

Response: `{"tags": {"Hypsiprymnodon_moschatus": 1}, "fileType": "image"}`

**Test load:**

```json
{"testLoad": true, "imageS3Key": "uploads/.../photo.jpg"}
```

## Deploy

```bash
cd lambda/ml
./deploy-container.sh
```

Account quota limits memory to **3008 MB**; timeout **180 s**.

## Invoked by

- `ecolens-tag-species` on S3 upload (EventBridge)
- `ecolens-search-by-file` for query-only search

Both roles need `lambda:InvokeFunction` on this function (identity policy + optional resource policy).

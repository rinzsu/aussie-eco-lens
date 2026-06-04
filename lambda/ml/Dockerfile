# P2-03 container: model weights are NOT in the image — use LAMBDA_MODEL_PATH + S3.
FROM public.ecr.aws/lambda/python:3.14

RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir onnx2torch --no-deps \
    && pip install --no-cache-dir onnx protobuf ml_dtypes numpy pillow opencv-python-headless

COPY ml/lambda_function.py ml/model_loader.py ml/infer.py ml/species_classes.py ${LAMBDA_TASK_ROOT}/

CMD ["lambda_function.lambda_handler"]

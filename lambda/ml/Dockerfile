# Lambda container image (P2-03 / P2-02). Model weights are NOT in the image — use LAMBDA_MODEL_PATH + S3.
FROM public.ecr.aws/lambda/python:3.14

RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir onnx2torch --no-deps \
    && pip install --no-cache-dir onnx opencv-python-headless protobuf ml_dtypes numpy rsa pyasn1

COPY lambda_function.py model_loader.py infer.py species_classes.py ${LAMBDA_TASK_ROOT}/

CMD ["lambda_function.lambda_handler"]

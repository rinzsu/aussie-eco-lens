# ecolens-ml only — Python 3.12 for megadetector (AussieEcoLense). Other Lambdas stay 3.14 zip.
FROM public.ecr.aws/lambda/python:3.12

ENV PIP_DEFAULT_TIMEOUT=600

RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu

RUN pip install --no-cache-dir megadetector tqdm \
    && pip install --no-cache-dir onnx2torch --no-deps \
    && pip install --no-cache-dir onnx "protobuf<=3.20.1" ml_dtypes numpy pillow opencv-python-headless boto3

COPY ml/lambda_function.py ml/model_loader.py ml/md_loader.py ml/infer.py ml/species_classes.py ${LAMBDA_TASK_ROOT}/

CMD ["lambda_function.lambda_handler"]

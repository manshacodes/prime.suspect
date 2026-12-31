FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
RUN useradd --system app && install -d -o app /data  # /data: the list of watched websites
USER app
ENV PYTHONUNBUFFERED=1

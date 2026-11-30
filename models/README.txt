# Local model files

Put your trained YOLO weights in `models/best.pt`, or place an exported OpenVINO model directory at `models/best_openvino_model/`.

Model weights are not tracked in Git because they are user supplied and can be large. The backend chooses the OpenVINO directory when it exists; otherwise it uses `best.pt`. You can set `YOLO_MODEL_PATH` to another file or directory.
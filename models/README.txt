Model files

- During website deployment, GitHub Actions downloads the public \`best.pt\` model and exports it to \`best.onnx\` for browser inference.
- The local Python backend uses \`best.pt\` or an OpenVINO model directory such as \`best_openvino_model/\`.
- Model weights are not committed to this repository. The public source is the VisDrone Object Detection and Tracking repository:
  https://github.com/aaf702/VisDrone-Object-Detection-Tracking
- The browser model uses a 512×512 input with integrated NMS. The 11 class names are defined in \`js/browserYolo.js\`.

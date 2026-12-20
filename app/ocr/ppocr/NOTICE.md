# PP-OCRv5 mobile

本程式使用 PaddlePaddle 團隊發布的 PP-OCRv5 mobile，依 Apache License 2.0 散布（見 LICENSE.txt）。模型權重未經修改。PDF 工作台自行實作影像前處理、區域偵測後處理、文字解碼及座標估算。

- [文字偵測模型來源](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/tree/e6f4fa85f00e168c862bc462aebca69eef9b3d3d) inference.onnx 重新命名為 det.onnx，SHA-256 為 a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d。
- [文字辨識模型來源](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/tree/ed152b8b495f84de93cda5709d768548a9127622) inference.onnx 重新命名為 rec.onnx，SHA-256 為 da72dc72ca4dc220df0dfde68c1dedc31c58d3e76a25871122e5056227d50092。
- dict.json 從同一辨識版本的 inference.yml 讀取 PostProcess.character_dict，依原順序轉存為 UTF-8 JSON 陣列，共 18,383 項。CTC 空白符號及空格在執行時加入。
- [ONNX Runtime Web 1.31.1](https://github.com/microsoft/onnxruntime/tree/v1.31.1) 使用 MIT 授權，隨附 ONNXRuntime-LICENSE.txt 與 ONNXRuntime-ThirdPartyNotices.txt。

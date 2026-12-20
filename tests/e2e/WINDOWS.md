# Windows 端對端測試

工作台不依賴以下測試套件。測試使用暫存的 PDF、設定檔與合成資料，不使用正式設定檔。建議在安裝專案開發相依套件後執行，測試期間會開啟多個視窗。

## 執行環境

- 將 Poppler 的 pdftotext、pdftoppm、LibreOffice 的 soffice.com 和 unzip 加入 PATH。請用可執行的實際路徑，含空白與中文的路徑也可用。
- 將 PW_CHROMIUM 指向 Edge 或 Chromium。用獨立的 Python 虛擬環境安裝 pikepdf，並設定 PDFE_PYTHON。未設定時 Windows 使用 python，其他系統使用 python3。
- 字型測試可以使用已安裝的 Linux 測試字型。Windows 上可把下面四個 Debian 套件的 usr/share/fonts 解到 dist/fonts-qa/usr/share/fonts，或用 PDFE_TEST_FONTS 指向等效的字型目錄。只在測試頁面載入真實字型資料與 FontFace，無需安裝到 Windows。

|套件|SHA-256|
|---|---|
|[DejaVu](https://deb.debian.org/debian/pool/main/f/fonts-dejavu/fonts-dejavu-core_2.37-6_all.deb)|8892669E51AAB4DC56682C8E39D8DDB7D70FAD83C369344E1E240BF3CA22BB76|
|[Inter](https://deb.debian.org/debian/pool/main/f/fonts-inter/fonts-inter_4.0~beta7+ds-1_all.deb)|6AFD9014550E04B58BCCF64B94F92AE1DBFD8018489B92DE835408970234C24C|
|[Liberation](https://deb.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_1.07.4-11_all.deb)|EFD381517F958B01969343634FFCBDD60056BE7779AF84C6F53A005090430204|
|[文泉驛正黑](https://deb.debian.org/debian/pool/main/f/fonts-wqy-zenhei/fonts-wqy-zenhei_0.9.45-8_all.deb)|CFED2C29164FF2F133E40ED2046610B172B8618D174840936AC4EC9B6FD668E7|

在空白的 dist/fonts-qa 目錄中放入並核對四個套件後，每份先用 tar.exe -xf 套件名.deb data.tar.xz，再用 tar.exe -xf data.tar.xz ./usr/share/fonts。解出的字型、Python、LibreOffice 和測試輸出留在 dist，不納入版本控制。

```powershell
$env:PW_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:PDFE_PYTHON = (Resolve-Path 'dist/qa-python/Scripts/python.exe').Path
$env:PDFE_TEST_JOBS = '5'
npm run check
npm run test:e2e
```

PDFE_TEST_JOBS 未設定時依序執行。測試執行器會把每支腳本的輸出集中顯示。仍須檢閱腳本印出的結果，例如儲存前後的檔名、畫面差異、版面和預期失敗的訊息。

## 原 22 支測試的原因與處理

|範圍|原測試|處理方式|
|---|---|---|
|字型與快取（5）|edit-page-text-fonts、font-identify、font-identify-engine、object-style-2、textbox-font|移除固定的 Linux 路徑和 fc-list 依賴，透過字型檔建立測試字型清單。重新載入後重建測試環境，效能情境仍至少比對 500 個候選。|
|Office（5）|word、word-layout、word-main、open-word、open-office|修正含中文或磁碟機代號的 URL、LibreOffice 設定檔與輸出目標檢查。Windows 的未安裝情境只替換 Office 版本偵測，維持實際 IPC。|
|視窗與座標（5）|align、cross-page-move、forms-tricky、object-menu、sticky-notes|保留實際點擊，調整捲動中心、縮放或可視範圍。表單選項在新版面可直接通過，保留原測試。|
|當機重啟（2）|recovery、save-over|在測試專用的 Electron 主程序內結束自己，避免只終止啟動器，讓復原測試能以同一份暫存設定檔重新啟動。|
|其他平台差異（3）|claude、file-info、pdf-protect|Windows 檢查 ACL 的讀取授權並等待文字編輯結束。依實際先畫好的頁面核對計時。以可指定的 Python 路徑執行 pikepdf 驗證。|
|文字辨識（2）|ocr-clear、searchable-pdf|修正大標題遺漏、同位置重複辨識及雙欄閱讀順序。沿用原有查核條件。|

新增的 workspace.mjs 使用畫布模擬相機，不啟動實體鏡頭。列印與語音測試也以模擬設備驗證流程。測試結果不代表每一台相機、印表機、語音引擎與 Microsoft Office 版本。

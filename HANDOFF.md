# PDF 工作台（PDFEditor）交接文件

這份文件寫給接手開發的人或 Claude，讓你不必翻過去的對話就能繼續做。最後更新為 2026-12-24，目前開發版本為 **v4.42.1**。

---

## 1. 專案在哪裡

| 項目 | 位置 |
|---|---|
| 程式碼（主要） | Forgejo：`https://forgejo.taiyopen.com/tsukiinuhibi/PDFEditor`，分支 `main`。**推送到這裡** |
| 程式碼（打包用副本） | GitHub：`https://github.com/Tsukiinuhibi/PDFEditor`。Forgejo 的「推送鏡像」會把每個新 commit 同步過來；不要直接在這裡改 |
| 更新與安裝檔 | Forgejo Releases：`https://forgejo.taiyopen.com/tsukiinuhibi/PDFEditor/releases`（公開） |
| 打包 | GitHub Actions（`.github/workflows/release.yml`），在 GitHub 的 Windows 機器上打包，再上傳到 Forgejo |
| 使用者 | 繁體中文（台灣），Windows。介面文字、版本說明、回覆一律用繁體中文 |

開始工作：

```bash
git clone https://forgejo.taiyopen.com/tsukiinuhibi/PDFEditor.git
cd PDFEditor
npm install
npm start          # 開啟程式（開發模式不會檢查更新）
```

---

## 2. 技術架構

- **Electron 45**（`main.js` 主程序、`preload.js` 橋接），渲染端主要是**一個檔案**：`app/index.html`，約 9,000 行，裡面有 CSS 和一個 `<script type="module">`。另有 `app/fontid.js`（v1.0.28，一般 `<script>`，對外 `window.FontId`）：字型辨識的比對引擎與 Google Fonts 清單，只用 canvas 與數學、不碰文件。沒有打包工具，也沒有框架。
- 函式庫都直接從 `node_modules` 載入：
  - `pdfjs-dist` 4.10.38：顯示、文字擷取、抓頁面上的圖片。含 cMaps 和標準字型，有啟用 worker，`isEvalSupported:false`。
  - `pdf-lib` 1.17.1：所有寫入，用全域 `PDFLib`。
  - `@pdf-lib/fontkit` 1.1.1（全域 `fontkit`）：嵌入字型子集，以及檢查字型有沒有某個字、量字寬。
  - `app/fonts/NotoSansTC-Regular.ttf`、`NotoSansTC-Bold.ttf`：思源黑體（Noto Sans TC，OFL 授權，`OFL.txt`），由 Google Fonts 的可變字型用 fontTools `varLib.instancer --static --update-name-table` 產生 400／700 兩個字重。**每個字形都補齊到 4 位元組（`glyf.padding = 4`）**：fontkit 做子集時會用短格式 `loca`（位移 ÷2），字形長度是奇數的話，子集裡後面的字形會壞掉。換字型時一定要再做一次。
  - `app/fonts/blank.ttf`（「PDFE Blank」，616 bytes，`scripts/make-blank-font.py` 產生）：每個碼位都對到一個空字形。字型辨識畫字時字型清單寫成「候選字型, "PDFE Blank"」，候選字型沒有的字就畫成空白（量得到墨跡高度 0），不會被系統的替代字型冒充。
  - `node-forge` 1.4.3：數位簽章（PKCS#7 detached）。
  - `gifenc`：輸出 GIF。
  - `tesseract.js` 7（全域 `Tesseract`）＋ `tesseract.js-core`：文字辨識（OCR），只打包三個 LSTM 版的 `*-lstm.wasm.js`（其餘在 `build.files` 排除）。語言資料放在 `app/ocr/lang/`：`chi_tra`、`chi_tra_vert`、`eng` 的 best_int 版（取自 `@tesseract.js-data`，MIT）。
  - `electron-updater`：自動更新。
- `app://` 自訂協定（`protocol.handle` + `net.fetch`）提供 `app/` 和 `node_modules/` 的檔案，有 CSP。`contextIsolation`、`sandbox:true`，渲染端只能透過 `window.desktop`（程式中叫 `DESK`）呼叫主程序。
- **preload 提供的 API**：`ready, info, openDialog, readFile, writeFile, saveAs(name, bytes, {avoid}), pathForFile, openExternal, setTheme, capture`（滴管用的視窗截圖）、`exportImages{defaultDir, chooseDir, plan, write, openFolder}, onOpenPath, onAppCommand`（滑鼠側鍵）、`update{state, check, install, on}`。
- 主程序允許寫入的路徑有白名單（`allowedDirs`）。轉存圖片的資料夾會記在 `userData/export-dirs.json`。

### `app/index.html` 的段落（用 `/* ====` 開頭的註解分段，用標題搜尋就找得到）

| 段落 | 內容 |
|---|---|
| Loading | 分頁（tabs）、`loadDoc`、`mountDoc` |
| Layout / Rendering | 版面、`renderPage`（先在畫面外畫好再替換） |
| UI state / Input | 工具列狀態、滾輪、鍵盤、空白鍵拖曳、中鍵自動捲動 |
| View aids | 網格、輔助線、標尺、貼齊（`snapPoint`） |
| Editing (pdf-lib) | **`mutate`**：所有修改都經過這裡 |
| Export pages as images | 轉存圖片對話框、`renderForExport`、`settleEdits` |
| Inline rich-text boxes | 文字方塊編輯器 `openTextEditor` / `commitTextEditor`、插入圖片 |
| Edit the PDF's own text | 解析內容串流並移除原文字（`removePageText`）、文字選取 |
| Annotation tools | 便利貼、文字標記、圖形、畫筆／橡皮擦、戳記 |
| Colour picker | `openColorPicker`（色環、滴管、最愛、常用）、`eyedropper` |
| 填色 | `fillAt`（洪水填色）、矩形、套索、節點 |
| Select / move / resize | 選取工具 `selectAnnot`、`commitAnnotBox`、旋轉 `geomDrag` / `commitGeom` |
| Image crop / Digital signature / Sidebar | 擷取圖片、數位簽章、側邊欄（縮圖、圖片、註解、附件、圖層） |
| 圖層 | 圖層面板與操作（PDF OCG） |
| Custom key bindings / Desktop | 自訂按鍵、更新 UI |

---

## 3. 核心概念（改程式前一定要懂）

### 3.1 文件狀態與分頁
- 全域 `S` 是目前分頁的狀態。`DOC_KEYS` 列出的欄位會在切換分頁時存進或換出，例如 `bytes, pdf, pages, undo, redo, handle, activeLayer`。新增「每份文件各自一份」的欄位時，要加進 `DOC_KEYS` 和 `blankDoc()`。
- `S.version` 每次重新載入都會遞增（全域計數器 `VSEQ`），各種快取都用它當鍵值。
- `S.pages[i]`：`{page（pdf.js）, w, h（以 pt 為單位，已套用旋轉的「視覺」尺寸）, rot, vp1}`。

### 3.2 所有修改都走 `mutate(label, async doc => {...})`
1. 用 pdf-lib 載入 `S.bytes`。
2. 執行你的函式；回傳 `false` 代表取消。
3. 存檔，把舊的 bytes 推進 `S.undo`。
4. `loadDoc(..., keepView)` 用新的 bytes 重新顯示。
- **預設另存新檔，可以選擇直接儲存**（v1.0.13 起只能另存；v4.21.0 起使用者要求「預設是另存新檔但還是可以選擇直接儲存檔案」）。〔另存新檔〕按鈕和 Ctrl+S 預設走 `saveAsNew()`；主程序的 `file:save-as` 仍會拒絕另存到 `avoid` 清單裡的原檔。直接儲存只能是使用者自己選的（〔另存新檔 ▾〕→〔儲存〕，或〔設定〕→〔存檔〕改 Ctrl+S），而且只走 `saveOver()`／`file:save-over`（見 3.9.46）。**不要加回修改就自動寫回原檔的功能。**
- 修改前，`mutate` 會先把畫筆筆跡（`flushPen`）和開著的便利貼（`closeNote`）存好。

### 3.3 座標
- 「視覺座標」：以 pt 為單位，左上角是原點，已套用頁面旋轉。UI、`getAnns` 回傳的 `a.x/y/w/h` 都用這套。
- PDF 座標：寫入時用 `visToPdf(i, box)` → `{rect, rot}`，點的轉換用 `toPdfPts(i, pts)`；反方向用 `flatPts(i, arr)`。
- 外觀串流：用 `formAP(doc, ops, w, h, rot, res)` 或 `imageAP(doc, png, w, h, rot)`。BBox 用視覺尺寸，再加上旋轉矩陣。

### 3.4 註解慣例
- 程式自己建立的註解都有 `PDFE:true`。調整大小、旋轉、改顏色時，會根據樣式重新產生外觀（`readAnnStyle` + `geomBox/geomLine/geomPoly/geomInk`）。外來的註解只更新幾何資料，並刪掉 AP，讓閱讀器自己重畫。
- 新增註解一律用 `addAnnot(doc, i, dict)`，它會自動加上目前圖層的 `/OC`，並依圖層順序重排 `/Annots`。
- 文字方塊是 FreeText，外觀是 PNG 圖片（用 canvas 畫，支援中文）。`PDFE_RT` 存的是可再編輯的格式化文字（JSON），`RC` 是 XHTML，`Contents` 是純文字。
- 插入的圖片是 Stamp（`Subj` 為「圖片」）；填色區塊是 Stamp（`Contents` 為「填色區塊」）或 Square／Polygon（`Subj` 為「填色」）。
- 旋轉的矩形、橢圓、戳記、圖片（v1.0.18，`ROT_BOX`）：PDF 沒有這些註解的旋轉屬性，所以把不旋轉的外觀存在 `PDFE_Base`（它填滿 `PDFE_BaseRect`），`/AP` 是一個包住它、繞中心轉 `PDFE_Rot` 度（畫面上順時針）的 Form，`/Rect` 是轉完後的外框。一律用 `setTurn(doc, dict, base, baseRect, deg)` 寫入，0° 會還原成一般註解。選取時 `annRot` 讀出不旋轉的方框和角度：`AS.box` 是不旋轉的方框、`AS.rot` 是角度，選取框用 CSS 旋轉；`dragAnnot` 把指標轉回物件自己的座標來調整大小。改樣式或大小時先重畫不旋轉的外觀（`shapeGeom`），再用同一個角度 `setTurn`。
- `getAllAnns(i)` 會回傳所有註解。**`getAnns(i)` 會排除隱藏中、或位在隱藏／鎖定圖層的註解**，所有可以點選、編輯的地方都要用 `getAnns`。

### 3.5 圖層（v1.0.12）
- 每個圖層是一個 PDF OCG，存在 `/OCProperties`；顯示狀態寫在 `/D /ON /OFF`，鎖定狀態存在 OCG 的 `PDFE_Lock`。
- 上下順序就是 `/D /Order`，`restack(doc)` 會依這個順序重排每頁的 `/Annots`。
- 巢狀圖層（v1.0.19）：`/Order` 裡，圖層後面接的陣列是它的子圖層，開頭是文字的陣列是有名稱的群組。`readOrderTree` 讀成樹（圖層 `{ref, id, kids}`、群組 `{group, label, kids, id}`，群組 id 是位置，例如 `g:1`、`g:0.2`），`writeOrderTree` 寫回（空群組會消失）。`readLayers` 回傳展開後的清單（上層在前，子圖層緊接在父圖層下方）並附上 `depth`。新增、刪除、移動圖層一律改樹再寫回，不要再直接寫平的 `/Order`。顯示／隱藏、鎖定一個圖層時，它底下的子圖層一起變（`famOf`）；群組的眼睛和鎖套用到整組。刪除父圖層時子圖層補到它的位置。
- 沒有圖層的文件會顯示一個虛擬的「圖層 1」（id 是 `__v`），第一次操作時 `materialize()` 才真的建立。
- `layerModel()` 用 pdf-lib 解析，並依 `S.bytes` 快取；`docHasLayers()` 用 pdf.js 快速判斷有沒有圖層。

### 3.6 修改 PDF 原文（v1.0.13）
- `csTokens` 會把內容串流拆成 token，`locateTextOps` 追蹤 CTM、Tm、字型寬度，算出每個顯示文字的運算子在頁面上的位置。
- `removePageText` 會把選取範圍內的運算子換成**等寬的空白位移** `[-n] TJ`，所以後面的文字不會移動。如果字型寬度不可靠（例如 Type3、沒有 Widths），就改用 `/PDFE_Hide BMC 3 Tr … EMC` 把文字隱藏起來。
- 新的文字寫進頁面本身（v1.0.20，見 3.8）。字型沒有的字（emoji、罕用字）才退回舊做法：FreeText，`Subj` 為「修改的文字」，外觀是 PNG。
- 14 種標準字型用 `PDFLib.StandardFontEmbedder` 取得字寬。Form XObject 裡的文字無法移除，這時會改成加底色把原文蓋住。

### 3.7 不閃爍（v1.0.14）
- `mountDoc({prev})`：頁數相同時，新的頁面元素會先沿用舊的 canvas，等新畫面畫好才替換。
- 剛編輯完的東西會加上 `.hold` class，暫時留在畫面上，等頁面重畫完成時由 `renderPage` 移除。`holdSelection()` 和 `clearHolds(i)` 負責處理這件事；`mutate` 失敗時要記得呼叫 `clearHolds`。
- `busy()` 一開始只擋住輸入，超過 450ms 才會顯示遮罩。
- 頁數改變時（v1.0.17）：`matchPages` 用 pdf.js 的 `page.ref`（pdf-lib 存檔後頁面物件編號不變）找出每一頁在修改前是第幾頁，舊畫面跟著頁面走。新頁面和尺寸改變的頁面（例如旋轉）由 `prerenderNew` 先在畫面外畫好，縮圖也先用這張圖縮小顯示。

### 3.8 修改原文寫成真正的文字（v1.0.20）
- `writePageText(doc, i, x, y, lines, box)` 把編輯器的格式化文字寫進頁面內容串流，用 `doc.embedFont(…, {subset:true})` 嵌入 Noto Sans TC 子集（只含用到的字）。粗體用 Bold 字型，斜體是 `Tm` 傾斜 0.25，底線和文字底色是 `re f`。
- 每段文字是一個區塊：`/PDFE_Text /<名稱> BDC q … Q EMC`。名稱指向頁面 Resources `/Properties` 裡的字典：`PDFE_RT`（`{lines, box}` JSON，再次編輯用）、`PDFE_M`（版面座標：方框左上角、x 向右、y 向上 → 頁面座標的矩陣）、`PDFE_Size`、`PDFE_Fonts`（這段用到的 Font／ExtGState 資源名稱，刪掉區塊時一起清掉）。
- 加到內容串流最後面（`appendPageContent`）：如果原本內容在最外層改了繪圖狀態（cm、gs、Tr…），先用 `q … Q` 包起來，所以包一次之後就不會再包。區塊開頭用自己的 ExtGState 把透明度、混合模式重設。
- 版面（`layoutReal`）和編輯器完全一樣：同一個字型（編輯器加 class `real`，字型 `"PDFE Sans"` 來自 `app/fonts`，`font-kerning:none`）、行高 1.3、內距 4 pt，基線在 `realBaseline(fs)` = 1.086 × 字級。編輯原文時，編輯器的位置讓第一行基線對齊原本的基線。
- 文字模式：`pageTextItems` 會標出每段文字屬於第幾個區塊（`blk`，依頁面順序，和 `pdfeBlocksIn` 的順序一致）。點區塊 → `editOwnText`（帶著原本格式），送出時 `cutPageBlock` 整段拿掉再寫新的；框選時碰到的區塊整段算進來。
- 系統字型（v1.0.27）：每段 run 可以有 `font`（系統字型家族）。`realFontInfo(font, bold)` 給出要用的 fontkit 字型與位元組：空字串是內建思源黑體；系統字型由 `systemFontBytes`（`queryLocalFonts` 的一般／粗體字面；.ttc 用 `sfntFromCollection` 拆出單一字面；沒有粗體字面就 `synthetic`，寫入時 `2 Tr`＋0.03 em 描邊）取得。每個（字型、粗細）只嵌入一次：先用 `subsetIsSound` 把子集讀回來檢查，壞了或授權要求整個嵌入（`embed:'full'`）就整個嵌入。
- fontkit 子集化的短 `loca` 問題現在在程式裡修好了（`patchFontkitSubset` 把奇數長度的字形補一個位元組），系統字型不用預先處理；內建思源黑體照舊已補齊。
- 存檔前（`commitTextEditor`，編輯器還開著）：`resolveRealFonts` 把讀不到的字型換成思源黑體並 toast；`realTextCheck` 找出「指定字型沒有、思源黑體有」的字 → 跳「字型裡沒有這些字」，選「回去修改」編輯器維持開著，選「這些字改用思源黑體」就 `missingToDefault` 拆 run；連思源黑體都沒有的字照舊退回 FreeText 圖片做法。
- 版面：`layoutReal(lines, strut)` 的字寬用各字型 fontkit 的前進寬（PDF 就是這樣畫），行高與基線用 `fontBoxMeasurer`（canvas 量的 ascent／descent，和編輯器的 CSS 一樣；v1.0.53：行距（字級×1.3 減字高）分上下兩半時，上半照 Chrome 取 floor、剩下的在下面——以前平均分，13 px 這類字級寫出來會比編輯器低約 1 pt）。新寫的區塊在 `PDFE_RT` 記 `lay:2`；沒有這個記號的（v1.0.52 以前寫的）再打開時，`readPageBlock` 用 `oldFirstBaselineDrop`（舊的平均分法）把編輯器往下移那個差距，重寫或尋找取代後文字留在原位，不會往上跳加上編輯器本身的字型（`realStrut`：思源黑體、最小字級）。直書 `layoutRealV` 用各字型的直書前進量，系統字型另外寫 `W2`（`verticalW2`：前進量、原點 x 取一半寬、原點 y 依 HarfBuzz：VORG 或 topSideBearing＋字形頂）。
- 打開原文時，一行裡的每一段（pdf.js 的每個 item，一段一個字型）各自用 `matchSystemFont` 把 PDF 的字型名（去掉 `ABCDEF+` 與 pdf-lib 的 `-1234`）對到已安裝、授權 `ok`、讀得到（直書還要有直書資料）的家族；對不到的那段用思源黑體（`joinRowPieces`、`mergeRuns`）。打開後沒改就按 Esc，不會跳缺字提醒（和 `edit.orig` 相同就不檢查）。
- 存檔前每個系統字型先試嵌入一次（`trialEmbedFonts`，在動文件之前）：失敗的改用思源黑體並 toast，打的字不會不見。授權（fsType）和「不能子集」從實際要嵌入的字型檔讀，不看目錄。可變字型（有 `fvar`）只能嵌入檔案的預設粗細：預設是一般粗細時，粗體用假粗體；預設不是一般粗細的，修改原文時灰掉（「可變字型，無法嵌入」）。
- 刪掉或重寫區塊時（`cutPageBlock`），沒有其他頁面在用的字型與 ExtGState 物件會整串刪掉（`dropObjectGraph`），重複修改不會讓檔案變大；假粗體和一般體共用同一份嵌入。
- `commitTextEditor` 選了「回去修改」時編輯器維持開著：換工具、換分頁、存檔、匯出圖片、打開別的編輯器都會停下來（`settleEdits` 回傳 false）。
- 字型選單在修改原文時也有：`fontBlockReason` 灰掉「授權不允許嵌入」（直書另外灰掉「沒有直書資料」）；`embed:'full'` 的字型選之前跳「整個字型會放進檔案」。
- v1.0.52 的修正：
  - 授權（`fontLicence`）：舊字型的 fsType 同時有 bit 1～3 好幾個時，照 OpenType 規定以最寬鬆的為準（0x0006＝限制＋預覽與列印 → 可以嵌入）；只有 bitmap 的照舊不能嵌入。
  - 整個嵌入的 CFF（.otf）：pdf-lib 的 `isCFF` 看 fontkit 沒有的 `font.cff`，會把整個 .otf 當 TrueType 寫（CIDFontType2＋`/FontFile2`，poppler 說 mismatch）。`markOpenType` 改寫成 CIDFontType0＋`/FontFile3 /Subtype /OpenType`，並拿掉 pdf-lib 寫的 `/CIDToGIDMap`（只有 CIDFontType2 才有，v1.0.53）；只限非 CID-keyed 的 CFF（CID＝字形編號，文字就是用字形編號寫的），CID-keyed 的（大型中日文 .otf）維持 pdf-lib 的寫法。子集是純 CFF 資料，照 pdf-lib 子集嵌入的寫法（它自己的 `isCFF`），不經過這裡。
  - 字面選擇（`chooseFace`，字型目錄分析的字面也用它）：照編輯器（瀏覽器 CSS 字型比對）挑——正體、一般寬度優先；一般字用 Regular，沒有就 500、再來較細的、再來較粗的（`faceWeight` 從字面名稱猜粗細）；粗體用 Bold，沒有就不含 semi／extra 的粗體，都沒有就一般字面假粗體（不會選到 Bold Condensed 這類窄字面）。
  - 第一次點頁面文字：`ensureFontInfo` 為了授權讀的那次（`readFace(face, {keep:true})`，`KEPT_FACE`，最多一個檔、5 秒）直接給接著的 `systemFontBytes` 用，同一個字型檔只讀一次。
  - 清空的頁面文字編輯器再選字型：編輯器本身的字型（strut）維持思源黑體（和存檔排版、再打開時一樣），字型從游標處開一段 run，存好的文字在編輯器顯示的位置。v1.0.53：游標所在的 run 還是空的（只有零寬字元）時，再選字型或字級是改它本身，不會再包一層。
- 這種文字是頁面本身的一部分：不能用選取工具移動，不屬於圖層。
- 方向（v1.0.21）：`pageTextItems` 替每段文字算出它在畫面上的方向 `rot`（0／90／180／270，順時針）和是否直書 `vert`（直書字型，或 `findStackedText` 找到的「一字一行」的假直書），並換算到「閱讀座標」（把畫面轉回 `rot`）：`base` 是基線（直書是欄的中線），`a0..a1` 是沿閱讀方向的範圍，`u` 是 PDF 座標的範圍（給 `removePageText`）。`lineOf`／`groupLines` 都在閱讀座標裡分行（直書的欄從右到左）。
- 編輯器（`openTextEditor` 的 `rot`、`vert`）用 CSS 轉向；直書用 `writing-mode:vertical-rl; text-orientation:upright`，錨點是右上角（`translateX(-100%)`）。`writePageText` 用同一個方向寫回：直書用 `layoutRealV` 排版、字型加 `vert` 特性（直書標點）並在嵌入後把 Encoding 改成 `/Identity-V`（Noto 的直書原點 880、前進 1000，和 PDF 預設 `DW2 [880 -1000]` 一樣，所以和瀏覽器排出來的位置一致）。區塊的 `PDFE_RT` 會記 `vert`，方向從 `PDFE_M` 算回來。
- `locateTextOps`／`fontMetrics` 認得直書字型（`-V` 編碼、`W2`／`DW2`），`removePageText` 用每段的方向算範圍；只有 Identity 編碼的 CID 字型才當作寬度可靠。

### 3.9 文字辨識（v1.0.22）
- 工具 `ocr`：拖曳框選 → `readRegion(i, box)`。先用 `pdfTextIn`（從 `pageTextItems` 取框內的字，依閱讀方向分行，直書也可以）；框內沒有 PDF 文字才做影像辨識：`ocrImage` 以約 300 dpi 繪出範圍並加白邊，交給 Tesseract。
- 設定是實測挑的：橫書用 `eng+chi_tra`（英文放前面，中英混排最準），直書用 `chi_tra_vert`；版面模式一律 `3`（自動）——直書用 5、6 都會讀成亂碼。
- 每次辨識跑兩次（v1.0.24）：原圖、`denoiseCanvas`（灰階＋3×3 中值濾波，用排序網路，A4 約 0.3 秒）各一次，取 `confidence` 高的。在 11 張測試圖（5 種雜點、小字、低解析度、乾淨大字／小字）上平均 100%，只用原圖 91%、只用去雜點 99%（乾淨低解析度小字會變差，所以兩次都跑）。整頁兩次約 4 秒。`tidyOcr` 拿掉中文字之間的空格，並把中文之間的半形標點轉回全形。
- 辨識前的處理（v4.23.1，`ocrPasses` → `ocrPrep`）：
  - 表格線、框線、底線（直線長過 4 個字高且 100 px，`ruleRects`）用紙的顏色蓋掉：有格線時 Tesseract 常把整張表當成圖片。
  - 字太大讀不出來（300 dpi 的標題、海報、商標，字高幾百 px 時是空白或亂碼）：`inkHeight`（Otsu 分墨與紙、多數是紙所以深底白字也行、8 連通取筆畫、去掉雜點／直線／稀疏的框、取第 80 百分位的高度）超過 80 px 就縮到 36 px（粗體商標字 50 px 仍讀不出，36 px 可以）。
  - 白邊從 24 px 加到 48 px（24 px 時自動版面偶爾漏掉一行開頭的字）。`ocrImage` 本身不變（尋找、轉存 Word 依 24 px 換算座標）。
  - 橫書再用「一整塊多行」（psm 6）讀一次（原圖與去雜點兩次中信心度高的那張），讀到的「字數 × 信心度」（`ocrWeight`）多 3% 加 0.3 以上才採用；平手用自動版面（多欄時欄位不會混在一起）。直書不加這次。
  - 同一次辨識裡有信心度 80 以上的行時，信心度低於 40 的行當成雜訊拿掉（`ocrJunk`，文字、字框、字數都不算）。
  - 測試 `ocr-clear.mjs`：36 pt 標題、96 pt 海報、110 pt 粗體商標字、60 pt 英文、黃底一行、寬框藍字、有格線的表格、深底白字、粉底紅字、兩欄、8 pt 小字，都要讀出 85% 以上的字、且不多出三分之一以上。
- Worker 從 `app://` 網址載入（`workerBlobURL:false`），所以 wasm 不受頁面 CSP 限制；辨識引擎第一次用時才載入，之後重複使用（`OCR.worker`）。
- 結果視窗 `#ocrPanel`：可修改、「複製文字」、橫書／直書切換（會重新做影像辨識）、PDF 文字時可改用影像辨識；可以拖標題列移動；Esc（任何焦點）關閉但保留工具。

### 3.9.1 字型辨識（v1.0.28）
- 結果視窗多了「文字｜字型」頁籤（`FONTID.tab`，新視窗沿用上次的頁籤）。切到「字型」才比對（`fontIdStart`）；已經在「字型」頁時，框選新範圍就直接比對。
- **PDF 本身的文字**：`pdfFontsIn(i, box)`（和 `pdfTextIn` 共用 `pickTextIn` 取框內的字）依 pdf.js 字型代號分組，字型資料從 `page.commonObjs` 拿（`name`、`missingFile`、`isType3Font`）。名稱去掉子集前綴與 pdf-lib 的數字尾巴；含 0x80 以上位元組的名稱（Word 在中文 Windows 用 Big5／GBK 寫的）用 `decodeFontName` 依序試 UTF-8、Big5、GBK、Shift_JIS。對本機字型用 `matchSystemFont`，再比對字型清單的中文名稱（`plainFontName` 先去掉 Word 加的 `,Bold` 這類樣式，粗體和一般合成一列）；字型清單還在背景讀中文名稱時，讀完會自動再對一次；PDF 標準字型用 `STD_FONT_ALIAS` 找同款（Helvetica → Arial／Liberation Sans／Arimo…）；都沒有就 `googleByName` 對 Google 清單。`GlyphLessFont`（OCR 軟體的隱形文字層）不列出，直接改做影像比對。〔用字形比對找相似字型〕對同一框做影像比對。
- **掃描檔**：Tesseract 用 `blocks` 輸出取得每個字的框（`ocrPasses` 兩次辨識共用，`OCR.glyphs` 留下較好那次的圖與字框；PDF 文字的框要比對字形時另跑 `ocrGlyphsOnly`）。Tesseract 的字框只大概對：中文常偏窄、偏移（民 32 px 寬，實際 48 px），直書時字框是壞的（x0 = x1 = 0），但每個「詞」的框是對的，`ocrSymbols` 會改用詞框等分。所以 `FontId.glyphsFromImage` 不信單字框，而是**從墨跡切字**：每行（Tesseract 的行框）找出筆畫（8 連通），在兩字中點附近找沒有墨跡的縫切開；中文字最多 1.1 個行高寬，多出來的外側筆畫給隔壁字（氵 這類部首貼著前一個字）；同一位置讀兩次只算一次。每行各自決定墨色與紙色（行內中位數偏暗就先反相：深色底的白字）。能比對的字太少時，換另一個書寫方向再讀一次（多欄直書框成寬的範圍時，第一次會被當成橫書）。
- **比對**（`FontId.identify`，`app/fontid.js`）：每個字放進 48×48 格子；候選字型的同一個字畫成和掃描字一樣高（上限 64 px）、加一樣的模糊，再比形狀（chamfer 距離 `exp(-d/1.5)`）× √墨量比 × 寬高一致 × 字級一致（同一字型的字應該用同一個字級，x 高度比例不同的字型因此被拉開）。第一階段所有字型只比 6 個字（一般字重、不模糊），前 24 名再用全部的字、一般與粗體各比一次，模糊程度用第一名估計（σ 0～2.5）。第一階段前 24 名都比不像的字當成認錯，不算。缺字超過 30% 的字型不列。字形完全相同（48×48 二值化後雜湊相同）的字型合併成一列（文泉驛正黑／等寬正黑）。每約 12 ms 用 MessageChannel 讓出一次主執行緒（`scheduler.yield()` 會搶在畫面重繪之前，實測只剩 10 fps）。750 個候選約 1.1 秒。
- **Google Fonts**：`FontId.GOOGLE`（`app/fontid.js` 的 `GOOGLE_LIST`，170 個：37 個中日文、133 個英文，`Noto Sans TC` 不列——它就是內建思源黑體）。`scripts/check-google-fonts.mjs`（會連網）檢查每個名稱與「有沒有粗體」都和 Google 一致，改清單後跑一次。`loadGoogle` 一次問 10 個家族（CSS2 API 的 `text=` 只下載要比對的字，去重複、依碼位排序，不送原文），整批回 400／404／413／414（名稱不對、請求太長）就逐一重試，回 429／403 等其他錯誤就不再問（不重試、後面的批次也不問，v1.0.52）；每個家族用自己的別名 `PDFE GF n` 載入（避免和本機同名字型混淆），同一批的字型檔一起載入；每個請求逾時 8 秒、整次最多 12 秒（`deadline`）；第一批就沒回應（沒有網路）就不再問後面的批次；同一批字這次執行快取。畫面上先列出每一組的本機結果，再做 Google；連不上時說明。CSP 的 `connect-src` 因此加了 `https://fonts.googleapis.com`（字型檔走 `font-src`，原本就允許 `fonts.gstatic.com`）。「也比對 Google Fonts」可關掉（`pdfeditor.fontid.v1`）。
- **結果**：每組（中文、英數字各一組，兩種都夠字才分組）最多 8 列：樣字、名稱、來源（本機／內建／Google Fonts、粗體）、相似度、〔套用〕或〔下載〕。〔套用〕＝文字方塊預設字型（`applyIdentifiedFont`）；字型選單在「預設」之後多一區「字型辨識結果」（`FONTID.recent`，最近一次找到的本機字型，PDF 本身的字型排前面、100%），編輯時反白文字就能一下套用。〔下載〕開 Google Fonts 的字型頁（`openFontPage`），並提示裝好後要重開程式（Chromium 的字型清單在程式啟動時建立）。
- 每次比對有自己的編號（`FONTID.run`）：〔重新比對〕、新框選會讓舊的那次安靜停下，不會兩次結果混在一起。
- v1.0.52 的修正：
  - 頁面還沒載入的字型（不在 pdf.js 的 `commonObjs`）：列「讀不到這個字型」（`unread`），不說「PDF 沒有記錄字型名稱」。
  - 「字型」頁等「文字」頁辨識同一個範圍（`OCR.reading`：正在讀的那次；`FONTID.waitRead`）：顯示那次辨識的進度（「辨識文字中…」＋進度條，`setOcr` 同步過來），不是靜止的「讀取中…」。
  - 在「文字」頁框新範圍時，被停下的那次比對自己的 `finally` 會放開 `FONTID.busy`（框新範圍不會開始新的比對，`run` 沒變），不會卡在忙碌。

### 3.9.2 更新後顯示更新內容（v1.0.29）
- 版本記錄 `app/CHANGELOG.md`：每版一段（`## PDF 工作台 vX.Y.Z`，最新在最上面），從 git 歷史補回了 v1.0.10 起的內容。`loadChangelog`（`fetch('CHANGELOG.md')`，讀不到回空陣列）、`parseChangelog`、`notesHTML`（只轉 `###`、`- ` 清單、段落、`**粗體**`、`` `code` ``，其他都先跳脫）。
- 啟動時 `checkWhatsNew(version, usedBefore)`：比對 localStorage `pdfeditor.seenversion.v1`（每次啟動都記下目前版本）。比記錄新 → 視窗「已更新到 vX.Y.Z」列出之後的每一版，〔全部版本記錄〕改列全部；沒有記錄但用過（`PROFILE_USED`：模組一開始 localStorage 就有 `pdfeditor.` 的鍵；或主程序說 Chromium 的 `Preferences` 檔在啟動前就存在）→ 這版和前一版；新安裝、裝回舊版、同一版 → 不跳。別的對話框開著（`#mask.show`）時每 0.5 秒再試。
- 設定 → 軟體更新：〔更新內容〕在設定視窗裡展開全部版本（程式一次只開一個對話框）。
- 下載好、還沒重新啟動時：主程序 `pointFeed` 記下 Forgejo 最新發佈（`latestRelease`），electron-updater 沒給更新內容（`latest.yml` 沒有）時用它的 `body`，提示列〔查看更新內容〕和設定頁才有內容。開發模式沒有自動更新，這段沒有自動測試。
- v1.0.51 的修正：`notesHTML` 也把段落裡的「##」當小標題，縮排兩格的「- 」是上一項底下的清單（發佈說明現在有用到）；記不住看過的版本（`localStorage` 寫不進去）時不顯示視窗（不然每次開都會跳出來）；主程式的 `notesText` 只拿掉 HTML 標籤，「<5 MB>」這類文字留著。

### 3.9.3 便利貼：人員名單、換作者、右鍵、複製貼上（v1.0.30）
- 人員名單（設定 → 人員）：localStorage `pdfeditor.people.v1` `{names, def}`。`PEOPLE` 在模組讀取時載入（存的不是名字清單就是 `null`），`seedPeople(user)` 在啟動拿到電腦帳號（`DESK.info().user`，瀏覽器是「使用者」）時建立。預設的名字就是 `AUTHOR`：所有新註解的 `/T`。`addPerson`／`removePerson`（至少留一個，刪掉預設時第一個接手）／`setDefaultPerson`。
- 便利貼視窗：標題的名字是按鈕（`.nau`），`showNoteAuthorMenu()` 在 `#ctx` 列出名單（目前作者在最上面打勾，不在名單裡也列）＋「其他名字…」（`#nauOther`，輸入的名字加進名單）。選的名字放在 `NP.author`，關閉時和文字一起存（`updateNote(..., author)` 只在作者改了才寫 `/T`；新便利貼 `createNote(..., {author})`）。點在 `#ctx` 裡不會關掉便利貼。垃圾桶（`.ndel`）每張都有：新的就不要，存過的刪除。
- 右鍵：`viewer` 的 contextmenu 先用 `noteAt(i, x, y)` 找滑鼠下的便利貼（任何工具，圖示至少 20×20 pt），有就 `showNoteMenu`（〔編輯〕〔複製〕〔刪除〕，開著的便利貼先存），沒有就回到選取（見 3.9.4）；點在打開的便利貼裡不跳選單。
- 複製貼上：`copyNote(i, a)` → `NOTE_CLIP`（文字、作者、位置、視窗大小），文字也放進系統剪貼簿；`LAST_CLIP`（`'pages'`／`'note'`）記最後複製的是什麼，Ctrl+V 照它貼（〔貼上頁〕永遠貼頁面）。`pasteNote()`：`PTR`（最後的滑鼠位置）下面是頁面就貼在那裡，否則貼在目前頁、原位置右下 16 pt；作者不變，一次復原。選取工具選到便利貼時（焦點不在縮圖區）Ctrl+C 複製、Ctrl+X 剪下它（`cutNote`）；點縮圖會取消頁面上的選取（`thumbClick`），之後的 Ctrl+C／Ctrl+X 就是頁面。
- v1.0.51 的修正：
  - 別的程式寫的、沒有作者（沒有 /T）的便利貼：作者顯示「（沒有作者）」，作者清單不勾任何名字；選了名字就寫入；複製貼上的副本也沒有作者（`createNote` 作者是空的就不寫 /T）。
  - 滑鼠不在頁面上連按 Ctrl+V：每次比上一張再往右下 16 pt（`NOTE_CLIP` 的位置跟著更新）。
  - 作者按鈕再按一次會關掉自己的清單（`ctx.dataset.for = 'nau'`，文件的 pointerdown 不先把它關掉）。
  - 讀不到電腦的使用者名稱（`DESK.info()` 失敗）時，人員名單照樣用「使用者」建立。讀進來時整理過（去空白、去重複）的名單馬上存回。
  - 右鍵另一張便利貼：開著的那張先寫入關上，再出現選單；在選取框旁或圖片框的工具列上按右鍵也會寫入關上開著的便利貼。
  - 拖曳中（選取的物件 `dragAnnot`、群組 `dragMulti`、旋轉或線條端點 `geomDrag`）選取變了（右鍵、Esc），拖曳就在那裡結束，什麼都不動；右鍵只有真的畫完一個圖形時才不選它底下的物件（`backToSelect` 回傳有沒有畫完）。

### 3.9.4 右鍵回到選取（v1.0.31）
- `viewer` 的 contextmenu（頁面和頁面之間的灰色處）：點在打開的便利貼、選取框旁的工具列（`.abar`）、擷取圖片框的工具列（`.xbar`）上 → 什麼都不做；便利貼 → 便利貼選單；其他 → `backToSelect()`，點在物件上再 `selectAnnot(i, annAt(...))`（最上面的那個；便利貼與簽章欄位除外）。文件上不再有頁面選單：頁面選單只在縮圖的右鍵（`showPageMenu`）。
- `backToSelect()`：開著的便利貼先存，正在畫的多邊形／多邊形線條（點數夠）、填色節點（3 個以上）畫完，不夠就安靜放棄；之後和〔完成 (Esc)〕一樣 `setTool('select')`（已經是選取就取消選取）。
- 文件上按下右鍵時，關便利貼的 pointerdown 不再處理（儲存會擋住輸入，右鍵事件會被吃掉），改由上面的處理先存。手形工具只用左鍵拖曳畫面。文字方塊工具按右鍵不再新增文字方塊。

### 3.9.5 設定檔（v1.0.32）
- 設定 → 設定檔：〔匯出設定…〕`exportSettings()` 把 `settingsSnapshot()` 存成「PDF工作台-設定-YYYYMMDD.json」（桌面版走另存新檔，瀏覽器版下載）：`{app:'PDF 工作台', kind:'settings', version, exported, settings:{鍵: localStorage 原文}}`，收所有 `pdfeditor.` 開頭的鍵，`SETTINGS_SKIP`（字型清單快取 `fontcat.v3`（舊的 `fontcat.v2` 也略過）、版本記錄 `seenversion.v1`）除外。新增的設定鍵自動包含；只屬於這台電腦的新鍵要加進 `SETTINGS_SKIP`。
- 〔匯入設定…〕`chooseSettingsFile()` → `importSettings(file)`：`parseSettingsFile` 不是本程式的設定檔或沒有可用項目就提示「這不是 PDF 工作台的設定檔」；有還沒另存的修改（`anyDirty()`）就先擋下、什麼都不寫（重新載入時若在「不儲存並關閉」按取消，設定會只套用一半）；否則先關掉設定視窗（一次只開一個視窗），確認「匯入設定」後寫入檔案裡的項目（其他的不動），`location.reload()`。匯出的另存對話框帶 `avoid`（開著的 PDF 與它另存的檔），不會蓋掉原檔。
- v1.0.51 的修正：
  - 已知的設定各有自己的形狀（`SETTING_SHAPE`、`settingShapeOk`：按鍵、顏色、戳記、最近用的工具、人員名單…）；格式對但形狀不對的值（手改過或壞掉的檔案）會略過，問題裡說略過幾項。沒列的鍵照原樣接受。
  - 匯入：先記下每個鍵原本的值，寫到一半出錯時全部放回（不會只寫了一半），提示「匯入失敗，設定沒有改變」，不重新載入。超過 2 MB 的檔案不讀。
  - 問題取代設定視窗的位置（`openModal` 會把前一個沒回答的視窗算成取消，不再 `closeModal(true)` 替別的視窗按「是」）；寫出會取代幾項、新增幾項，檔案裡有人員名單時說明人員名單與預設作者也會換。
  - 匯出：讀不到這台電腦的設定（`localStorage` 不能讀）時不寫檔，提示「讀不到」（`settingsSnapshot` 的 `unreadable` 不會寫進檔案）。
  - v1.0.52：是物件的設定也檢查已知的內部值（`likeDefaults`）：檢視的網格 1～100 mm、文字方塊的字級 4～400、各工具的線寬／橡皮擦大小是正數、透明度 0～1、顏色是字串、虛線是是非值；不對就整項略過。v1.0.53：轉存圖片的設定（`export.v1`）也檢查（DPI 24～1200、品質 10～100、序號起始是 0 以上的整數、格式與範本是字串）；列印、尋找、字型辨識、功能區的讀取程式本來就逐項檢查，維持只看是不是物件。
  - 設定裡的字型名稱（文字方塊的字型、最近用的字型）是這台電腦裝的字型：別台電腦沒有時會改用替代字型，不會出錯。

### 3.9.6 選到物件時工具列換成它的編輯功能（v1.0.33）
- 選取工具選到本程式畫的物件（有 `PDFE`）：`selectAnnot`／`deselectAnnot` 呼叫 `paintObjBar()`，`#hint.objbar` 顯示「已選取：<名稱>」＋`styleBar(kind, readObjStyle(dict), true)`（`objKind(dict)` 依 Subtype／`BE`／`LE`／主旨對到工具：rect、ellipse、cloud、line、arrow、polygon、polyline、pen、hlText、underline、strike、fill；填色只有顏色與透明度）。其他軟體的物件沒有樣式列；文字方塊、戳記、圖片、「點選區塊」的填色見 3.9.7。
- 改樣式：`#hint` 的物件模式點擊／變更 → `restyleSelected(patch)`（排隊一個接一個，對著改的當下選的那個物件）→ `restyleAnnot`：一次 `mutate('已變更樣式')` 寫 `C`、`IC`、`BS`、`CA`、`LE`（封閉箭頭的 `IC`＝線條顏色；填色的顏色與填色一起改）後 `regenAP` 重畫，然後重新選取。工具預設（`STYLES`）不變。
- `regenAP(doc, i, dict, st, map, nb)`：Line／Square／Circle／Polygon／PolyLine／Ink 依幾何重畫（調整大小 `commitAnnotBox` 也用它，傳 `map`、`nb`）；旋轉過的矩形類用 `boxTurn` 的 `baseRect` 重畫再 `setTurn` 同角度；Highlight／Underline／StrikeOut 從 `QuadPoints` 用 `markupGeom` 重畫（`createTextMark` 也用它）。區域螢光筆（`addHighlight`）從這版起有 `PDFE` 與主旨「區域螢光筆」。

### 3.9.7 文字方塊、戳記、圖片、區塊填色的樣式列（v1.0.34）
- `objKind` 再認得：`FreeText` 有 `PDFE_RT` → `textbox`；`Stamp` 主旨「戳記」→ `stamp`（沒有 `PDFE` 的舊戳記也算）；`Stamp` 主旨「圖片」→ `image`；`Stamp` 主旨「填色」（點選區塊）→ `fill`。提示列由 `objBarHTML(kind, dict)` 產生；`restyleAnnot` 依種類分派到 `restyleTextBox`／`restyleStamp`／`refillStamp`。物件的變更都經過 `objChange(ob, fn)`（排隊、只對還在畫面上的那個物件、改完重新選取）。
- **文字方塊**：`textBarHTML(tbObjStyle(rt), true)`（第一段的值；粗斜底線要每段都有才算開），字型選單 `openFontMenu(anchor, at, {cur, onPick})`。`restyleTextBox` 把改的那一項套到 `PDFE_RT` 的每一段（`'toggle'` 依套用當下的內容反轉），strut 用 `{size:最小字級, font:'', bold:false}`（同重新開啟編輯時），`textBoxFields`（建立、修改原文、改樣式共用）寫回，左上角不動。
- **重畫都照物件自己的框**：外觀的 `/Matrix` 是「畫的當時」的頁面方向，頁面之後再旋轉，物件會跟著頁面轉（側躺），所以重畫不能用目前的頁面方向。`ownFrame(doc, dict)` 取出那張圖（拆掉透明度層）的 BBox、`/Matrix`、沿它自己方向在頁面上的寬高與中心；換像素用 `samePicture`（框與方向完全不變），換成別張用 `ownPicture`（同方向、新大小、中心不動）。文字方塊例外：和雙擊編輯一樣，重新排版成目前畫面的正向。
- **戳記**：`placeStamp` 從這版起存 `PDFE`、`PDFE_Stamp`（`{t, c, kind, who, custom?, when}`）。顏色：同設定換 `c`、用原本的 `when`／`who` 重畫（`drawStamp` → `samePicture`）；〔更換戳記…〕：`openStampPicker({spec, pickOnly:true})` 回傳選到的（不改 `STAMP_SEL`），`replaceStamp` 中心與方向不動、縮放比例＝舊戳記沿自己方向的寬／它的原寬（舊戳記沒有設定時：和原本一樣高）、時間現在、作者目前使用者。舊戳記沒有顏色鈕。
- **圖片**：〔更換圖片…〕：`pickImage()`（`chooseImage` 也用它）→ `replaceImage`：新圖等比例放進舊圖自己的框裡置中（`ownPicture`，方向不變），`Contents`＝檔名。
- **透明度（戳記、圖片）**：`CA`＋`fadeAP`：外觀外面包一層 `q /GS0 gs /B Do Q`（`PDFE_Fade` 指向裡面的外觀，BBox＝`formFrame`），再改時先拆掉舊的一層，100% 就不包。旋轉過的用 `uprightAP`／`uprightBox`／`setUpright`（`setTurn` 同角度）。
- **區塊填色**：`refillStamp` 從外觀圖 `/Im0` 的 SMask 取回遮罩重新上色（不重新偵測區域；整塊都不透明時 pdf-lib 不寫 SMask，當作全部 255），用 `samePicture` 換上去；只換顏色時每個像素保留原本的 alpha。`fillAt` 透明度不是 100% 時寫 `CA`（給提示列顯示）。
- v1.0.51 的修正（v1.0.33、v1.0.34 留下的）：
  - 選的值跟物件原本的一樣（`sameStyleVal`）：`restyleAnnot`、`restyleStamp`、`refillStamp` 都不寫、不留復原步驟。
  - 透明度清單（`opacitySel`）：不在清單上的值（預設樣式的 60%、45%）照實際值顯示並選著。v1.0.34 以前的區塊填色沒有 CA、透明度只在圖的遮罩裡：`fillAlpha` 讀遮罩最不透明的那點，物件列顯示那個值。
  - `refillStamp`：遮罩不是一個像素一個位元組（別的程式存過）時不重填，提示「無法變更這個填色」。
  - 戳記：找不到它的圖（外觀不是圖）時換色會提示；`ownFrame` 對不是圖的外觀回傳 null（PDFDict 也有 `.dict`，是 Map，要用 `instanceof PDFDict` 判斷）。
  - 戳記選擇器：標準戳記換過顏色後再開，選中的是它的標準樣子；沒有重選就按〔使用此戳記〕，用的就是看到的那個（標準顏色）。
  - 區域螢光筆（主旨「區域螢光筆」）換樣式時 `markupGeom` 不加 2 pt 邊（外框＝它的範圍，第一次換樣式不再變大）。
  - 多邊形線條（PolyLine，沒有內部）套用有填色的預設樣式時不寫 IC。
  - `regenAP` 的 `st` 一定要傳（拿掉沒用到的預設值）。

### 3.9.8 擷取圖片：刪除、更換；另存時清掉用不到的資料（v1.0.35）
- **紅框**（`detectImages`）：框住圖片**看得到的部分**（跟著裁切路徑與表單的 BBox；pdf.js 的 `constructPath` 的 `minMax` 不含曲線，所以自己從路徑運算子算外框），另外記 `full`（整張圖、不裁切）。`nativeScale` 用 `full` 算像素密度。
- **對到內容**：`imageDrawsIn(doc, i)` 用 pdf-lib 走頁面內容與它畫的表單（`csTokens`：內嵌圖片 `BI…EI` 現在是自己的運算子 `{op:'BI', s, e}`），列出每個畫圖指令：所在的內容（`holder`：頁面或表單）、位元組範圍、圖片單位正方形到頁面的矩陣 `M`、裁切、`full`／`box`（畫面座標）、像素大小。紅框與指令用 `full` 對（四邊差 ≤ 1.5 pt）。`imageKey`：同一物件或內容相同的副本＝同一張圖。
- **刪除**（`deletePageImage`）：`findImageGroup` 找出點的那個紅框下的指令（疊在一起的都算）與全文件同一張圖的各處；多處先問〔只刪這一張〕〔全部 N 處都刪〕，看得到的範圍 ≥ 頁面 90% 先確認。指令換成空白（`editHolder`，頁面合併成一段串流）；「只這一張」而指令在被畫在多處的表單裡時，`cloneChain` 先複製表單再改。圖上看不見的文字（`removePageText(…, {invisibleOnly:true})`，繪製模式 3、7）一起刪；改過的頁面拿掉 `/Thumb`、`/PieceInfo`。`purgeImages`：沒有指令再畫的圖片，從走過的資源拿掉名稱，`reachableRefs` 確定沒人指到後才刪物件（含 `SMask`／`Mask`）。
- **更換**（`replacePageImage`）：`pickImage()` → `openReplaceDialog`（預覽、保持比例／填滿、〔↺〕〔↻〕、只這一張／全部 N 處）→ 指令換成 `q T cm /PDFE_Im<n> Do Q`。`replaceArea`／`replacePlacement`：新圖在畫面上是正的，舊圖刻意的斜角（不是 90° 倍數）保留，90° 轉向與翻轉不帶過去；`T = M_new · M⁻¹`，所以新圖仍在舊圖的裁切裡。疊在一起的只換第一張、其他刪掉。
- **另存時清理**：`saveAsNew(bytes, suffix, {clean = true})` 先 `pruneUnused`（從 trailer 的 `Root`、`Info`、`Encrypt` 標記找得到的物件，其他刪掉；沒東西可刪就原封不動）。照原樣存、不清的：加密的檔案（trailer 有 `/Encrypt`：pdf-lib 會把仍是密文的字串放進新的物件串流）、有數位簽章的（`hasSignature`：簽章欄位有 `/V`，或有 `/Perms`）、有 pdf-lib 讀不懂的物件的（`hasUnreadable`：`PDFInvalidObject`，它指到的東西看不到）；`S.signed` 時也不清。數位簽章在簽之前先清、簽好的不再動。`purgeImages` 在有讀不懂的物件時不刪任何物件。
- 表單物件沒有自己的 `/Resources`（用畫它那一層的）：`addXObject` 先複製一份當時有效的資源（指令記在 `draw.res`，表單鏈記在 `chain[k].pres`）再加名稱。
- v1.0.50 的修正：
  - 整個被裁掉的圖片：看得到的範圍是「沒有」，不是整頁（`boxMeet` 的 null 當參數是「沒有限制」、當結果是「沒有交集」，兩處都分開判斷）。以前它的紅框蓋住整頁，更換時新圖也放滿整頁。
  - 疊在同一個紅框下的圖片：新圖放在看得到最多的那張的範圍（`mainOf`），其他的拿掉。
  - 「同一張圖」：`imageKey`（32 位元雜湊）只用來縮小範圍，最後比對位元組（`sameImage`）。
  - 註解外觀、圖樣（pattern）、Type3 字型畫到的圖片與表單（`usedElsewhere`）：`purgeImages` 不拿掉它們的名稱與資料；`cloneChain` 遇到它們用到的表單先複製再改（「全部 N 處」也一樣：N 只算頁面內容畫的地方），頁面上的刪除或更換不會改到註解外觀。
  - 〔刪除圖片〕／〔更換圖片…〕進行中再按一次不會再做一次（`IMG_JOB`）；選的圖片的預覽（object URL）在更換對話框關掉後釋放。
  - `reachableRefs` 也走 trailer 的 /ID（有的檔案把它存成獨立物件，以前另存時會被清掉）。
- v1.0.51 的修正：
  - `usedElsewhere` 也讀沒有自己 /Resources 的 Type3 字型、圖樣與軟遮罩群組（ExtGState 的 /SMask /G）：它們用畫它們那一層的資源，裡面 `Do` 的名稱算在使用中，不會被拿掉。
  - v1.0.52：沒有自己資源的內容依「內容＋用它的那一層資源」記住（`ownSeen`）：兩頁共用同一個 Type3 字型、名稱在各頁對到不同的圖時，每一頁的那張圖都算在使用中。
  - `cloneChain` 的複本以「畫它的地方」（上一層 holder＋指令位置）為鍵：共用表單裡同一個位置只複製一次（「全部 N 處」時不會多出用不到的複本）。
  - 〔刪除圖片〕／〔更換圖片…〕進行中再按會提示「圖片還在處理中」；`openModal` 開新視窗時，前一個還沒回答的視窗算取消（以前等它的程式會一直等下去）。

### 3.9.9 多選與對齊（v1.0.36）
- **多選**（`MS = {i, items, els}`，只在同一頁、只有能移動的物件 `movableAnn`）：「選取」工具 Shift＋點物件 `toggleMulti`（Shift 按在選取物件的把手上仍是轉 15°／調整比例，不改選取）；在空白處拖曳 `startMarquee`：完全在框內的物件（`getAnns`，隱藏、鎖定圖層的不算）。`setMulti` 畫 `.asel.multi` 外框、`#hint.objbar.multi` 顯示 `multiBarHTML`。點空白、Esc、換工具、`mountDoc` 都清除。
- **一起移動／刪除**：`dragMulti` 拖其中一個，全部平移（不吸附參考線）；Delete／〔刪除〕`deleteMulti`。`commitAnnotBox` 的移動與調整大小抽成 `moveAnnotInDoc(doc, i, id, ob, nb)`，`moveObjects(i, moves, label)` 在一次 `mutate` 裡逐一呼叫，完成後重新選取同一批。
- **對齊**（`alignSelected(kind, to)`）：以 `getAnns` 的外框（旋轉過的是轉後外框）為準，對齊到整體外框或頁面（`ALIGN_TO`）；**平均分配**（`distributeSelected(axis)`，3 個以上）：依中心排序，頭尾不動，相鄰空隙相等。
- PDF 原本的文字與圖片不能移動，所以不能多選對齊（之後要做得先讓它們成為可移動的物件）。
- v1.0.50 的修正：
  - 群組拖曳中按 Esc：回到原位，仍然選取，不寫入（`dragMulti` 拖曳時在 window 的 capture 階段聽 keydown，不讓它再清掉選取）。
  - 框選：部分在頁面外的物件以頁面內的部分判斷（框本身只到頁緣）。
  - 有東西選取時在空白處框選：框從按下的那一點開始。放掉選取時頁面上方的列（`#hint`，物件列）會收起來，頁面跟著往上移它的高度（約 36 px），所以起點在放掉選取「之前」就先算好（`startMarquee(i, e, add, at)`）。頁面跟著列移動這件事本身照舊：試過用捲動補回去，但列出現時視窗最上面那一條會被擠出畫面（選取框上方的旋轉把手就看不到了）。
  - Shift＋點選取外框：加入或拿掉「一般點一下會選到的那個」（`pickUnder`：`elementsFromPoint` 找最上面的 `.annhit`，`HIT_ANN` 記著它的物件），所以選取外框裡面的物件也能加入。
  - 方向鍵微調還沒寫入時按 Shift＋點：先寫入（`flushNudge`），群組從物件現在的位置開始。
  - `deleteMulti`：刪除成功才放掉選取（有簽章的文件按〔取消〕時仍然選著）；進行中再按一次不會再做（`MS_DEL`）。
  - 群組拖曳中視窗失去焦點或指標被取消（`blur`、`pointercancel`）：跟 Esc 一樣回到原位，事件也一起拿掉。
- 方向鍵微調（v1.0.51，`NUDGE = {doc, i, id, ob, nb}`）：停手 0.5 秒後寫入，不管那時選著什麼（放掉選取也不會不見，寫入後原本的選取保留）；任何其他修改（`mutate` 一開始）、復原／重做、存檔、換分頁或關分頁、Shift＋框選、Shift＋點，以及列印、轉存圖片／Word、附件（`settleEdits`）與在新分頁開啟（`openInNewTab`，v1.0.52），以及複製／剪下頁面（`copySelected`）、數位簽章（`openDigiSign` 先 `settleEdits`，v1.0.53）都會先把它寫入；正在寫的那次也會等（`flushNudge` 先等 `NUDGE_RUN`，所以一律呼叫它，不看 `NUDGE`）。復原時先寫入再復原，所以復原的就是這次微調。計時器只在沒有別的事進行時寫（`nudgeWaits`：按著滑鼠、文字方塊或便利貼正在寫、正在畫多邊形或填色外框、正在選擷取範圍、處理中、有視窗開著），不然再等一下；一次只寫一個（`NUDGE_RUN`，`mutate` 也等它）；開文字方塊來編輯前先寫入，編輯器從新位置開始。
  - 關掉最後一個分頁：`showWelcome` 先放掉選取，物件列跟著收起來。
  - 「對齊到」選單打開又關掉、沒有改的時候焦點還在選單上：Delete、Esc 照樣作用在選取的物件上（keydown 先把焦點拿掉）。

### 3.9.10 物件的上下層級（v1.0.37）
- **順序就是每一頁 `/Annots` 的順序**：後面的蓋在上面（pdf.js 依序畫；感應區 `.annhit` 也依序疊，點到的是最上面那個）。有圖層時 `restack` 先依圖層排（未分層在最下面），同一個圖層裡維持先後。新物件加在最後（`addAnnot`）。
- `stackPlace(doc, i, id, how)`：只在同一頁、同一個圖層的物件之間移動（`how`：`front`／`forward`／`backward`／`back`，或 `{rel, above}`：放到另一個物件的上面或下面，並換到它的圖層）；便利貼的彈出視窗（`/Parent` 指向它）跟著走；別的物件的彈出視窗離它很遠時（有些程式把彈出視窗全放在最後），位置以那個物件本身為準，一步不會變長；連結、表單欄位等不算一層，相對位置不動；最後 `restack`。`stackObj(i, id, how, label)`：一次 `mutate`，選取保留；同時只做一個（`STACKING`：按住快速鍵或連點時，進行中的那次做完才接下一次）；已經在最上／最下：只提示、不產生復原步驟（先用 `layerModel` 判斷，已簽署的文件不會先跳出確認）；鎖定圖層：提示。
- 入口：選取物件旁小工具列的四個鈕（`Z_BTNS`，簽章欄位以外都有）、Ctrl+Shift+] ／ Ctrl+] ／ Ctrl+[ ／ Ctrl+Shift+[（看 `e.code`，已加進 `RESERVED`，打字時不作用）、圖層面板物件的右鍵選單、在面板裡拖曳物件列（只能放在同一頁的物件上；鎖定圖層的不能拖也不能放）。
- 圖層面板：物件清單預設展開（`LY_FOLD` 記住收合的），依頁分段（`.ly-pgh`「第 N 頁」），同一頁最上面的排第一；選到的物件反白（`markLayerSel`，由 `paintObjBar` 呼叫，多選時每個都反白）。物件換圖層（拖到圖層列、右鍵「移到圖層」、選取列的圖層選單）會放在那個圖層該頁的最上面；「把未分層的物件放進目前圖層」維持原本的相對位置（`moveObjToLayer(..., {front:false})`）。
- 把物件拿掉再加回去的修改用 `keepPlace(doc, i, oldRef, fn)`：換色重填（填色工具點在原本的填色上）、橡皮擦擦掉筆跡的一部分，新物件放回舊物件的位置與圖層，不會跑到最上面或目前圖層。之後新增這類修改也要用它。

- v1.0.50 的修正：
  - 鎖定的圖層（`PDFE_Lock`）：物件拖到它那一列（或它的物件上）會提示「這個圖層已鎖定」；物件選單的「移到圖層」不列鎖定的圖層，鎖定圖層上的物件不能移動或調整前後（`moveObjToLayer` 也擋）。注意：別的程式用 /D /Locked 鎖的圖層，這個程式不當成鎖定。
  - 沒有圖層的物件在有圖層的文件裡已經在最上（下）面：提示「已經是不屬於任何圖層的物件裡最上面的」。
  - 拖到原本的位置（或拖到自己圖層那一列、已經在最上面）：有簽章的文件先在副本上試（`stackPlace` 不是 'moved' 就不做），不會白問；沒有簽章的文件由修改本身判斷，沒有變就不留復原步驟（`moveObjToLayer` 也一樣）。
  - 用圖層面板調整前後、移到圖層、隱藏之後，頁面上原本選取的物件或群組保持選取（`pageSel()`／`reselect()`；`layerEdit` 也用，變成隱藏或鎖定的就不再選）。
  - 收合的清單依文件分開記（`lyFold()`，WeakMap）。
  - `keepPlace` 依原本的順序找位置，/Annots 裡的 null 或重複的參照不會把新的物件往下拉。
- v1.0.51：鎖定的圖層保住它的物件：面板不能隱藏或刪除它的物件（選單反灰，按眼睛會提示，`toggleObjHidden`／`deleteObjs` 也擋）；合併時上下任一層鎖定就不合併；鎖定的圖層不能刪除；刪除圖層「保留物件」時移到最近一個沒鎖定的圖層（先往下找），都沒有就不分層。

### 3.9.11 列印（v1.0.38）
- 入口：Ctrl+P（已加進 `RESERVED`）、工具列「檔案」的分段按鈕「輸出」（`ACTION_MENUS.output`：列印、轉存圖片；原本的〔轉存圖片〕按鈕併進來）。
- **排版是純計算** `printPlan(st)` → `{paper:{w, h}, sides:[{items:[{i（null＝空白頁）, x, y, w, h, rot, clip?, border?}], label, poster?}], duplex, sheets}`（點為單位，紙的左上角為原點）：
  - 一般：每面一頁，方向和紙不同時轉 90°（`fitIn`），縮放 `fit`／`shrink`／`actual`／`custom`，置中；邊界 0／5／10 mm。
  - 多頁合一：`NUP_GRID`（2、4、6、9、16），順序 `h`／`hr`／`v`／`vr`，框線；方向「自動」＝第一頁放得比較大的那個（格子裡的頁不轉向）。
  - 手冊：補成 4 的倍數，第 t 張正面＝[N−1−2t, 2t]、背面＝[2t+1, N−2−2t]（右翻左右對調），紙橫放；雙面時固定短邊翻頁（`duplex` 選單停用），也可以只印正面或只印背面。
  - 海報：放大 %、重疊 mm、方向自動＝第一頁需要的張數少的那個，海報置中在所有紙上；每張的 `clip` 是紙上能印的範圍；超出不到 1 mm 不多用一排紙（595 × 842 的「A4」頁）；裁切記號與標籤畫在邊界裡。
  - 反向列印把面倒過來（手冊雙面時以整張為單位）。
- `drawSide(plan, side, k, st)`：白底，每個項目只畫紙上（`clip` 裡）看得到的那一塊（`printPiece`：pdf.js `render`，`intent:'print'`、列印用的選擇性內容設定，所以隱藏的圖層與標成不列印的註解不會印；「只有文件」不畫註解與表單）；黑白時轉灰階。預覽（`previewPrint`，快取 `PR_CACHE`）和列印用同一套。
- **送印** `runPrint({dialog})`：每一面畫成 品質/72 倍的 JPEG，放進 `#printRoot`（body 最後一個子元素；`@media print` 時只顯示它，`@page` 設成紙張大小、邊界 0），主程式 `print:run` 用 `webContents.print`（`silent:true`；〔印表機內容…〕是 `silent:false` 的系統列印對話框，給紙匣、裝訂等驅動程式設定），帶 `deviceName`、`copies`、`collate`、`duplexMode`、`color`、`landscape`、`pageSize`（微米）。準備中可以按〔取消〕；Esc 和點遮罩在準備時無效（`S.exporting`）。印完 `#printRoot` 清空。
- 印表機清單（`print:printers`）第一項是「系統預設印表機」（不帶 `deviceName`；Electron 的 PrinterInfo 沒有「預設」欄位）。設定依印表機存在 `pdfeditor.print.v1`（`{last, by:{印表機: PRINT_DEF 的項目}}`；範圍、份數、奇偶、反向每次重來）。
- 沒有印表機（清單是空的或讀不到）：印表機選單下有提示、〔列印〕停用，〔印表機內容…〕還能用。超過 100 張紙（張數 × 份數）時，第一次按〔列印〕只把按鈕改成「確定印 N 張」，再按一次才開始。換到沒用過的印表機時畫面上的設定不變，用過的才帶入它的設定。共用的 `parseRange` 把「1 - 3」當成一個範圍，只有一個「-」算格式錯。
- 列印視窗的 `@page` 與每一面用公釐（紙張本身的大小），每一面比紙短 0.3 mm，避免多出空白頁；每一面的圖只載入不先解碼（大文件不一次佔用全部記憶體）。
- **還沒在真的印表機上試過**（開發環境沒有印表機，測試用 `printToPDF` 代替）：要在 Windows 上用 Microsoft Print to PDF 和一台實體印表機各印一次 A4 直式、手冊、每面 2 頁、雙面，看張數、方向、縮放對不對。
- 測試接口：主程式的 `global.__pdfePrinters`（印表機清單）、`global.__pdfePrintHook(wc, opts, cb)`（送印）；`print.mjs` 用 `printToPDF({preferCSSPageSize:true})` 檢查印出的張數與紙張大小。`__pdfapp.printState()`、`printPlanNow()`、`printPlan(st)`、`parseRange`。
- v1.0.49 的修正：
  - 頁碼：超出範圍說「頁碼要在 1～N 之間」，剛選「自訂」還沒輸入時不顯示紅字。
  - 數字欄位：`printNum` 在 change 時把空白、太小、太大改成實際使用的值並顯示在欄位上（份數 1～999、比例 1～1000、放大 10～1000、重疊 0～50）。讀回存著的設定時也一樣，選項只收視窗有的值（品質 150／300、邊界 0／5／10、多頁合一 2／4／6／9／16）。
  - 頁面畫在紙上的位置取整數像素，不重新取樣。
  - 一般與多頁合一的雙面列印，每一面標「第 K 張正面／背面」。
  - `PRINTOPEN`：尋找印表機時顯示忙碌，再按 Ctrl+P 不會開第二個視窗；印表機清單 8 秒還沒來就照「找不到印表機」開視窗。`printWindow` 的 `finally` 一定把 `PR` 放掉。
  - 印表機一直沒回應：〔取消〕和 Esc 結束等待（`job.wake`），並提示已送出的頁面可能仍會印出。列印中（準備或送出）按 Esc 都等於〔取消〕。
  - 列印視窗開著時，從檔案總管開啟的 PDF 等視窗關掉才開（`openFile` 等 `PR`，並提示「關閉列印視窗後會開啟…」；畫面上已經沒有視窗時不再等），列印的仍是原本的文件。
  - 存著的設定裡視窗沒有的選項（例如雙面 `zzz`）改回預設（`printChoices` 從表單讀出每個選單的值）。
  - 瀏覽器版的列印按鈕用 `title` 說明為什麼不能用。

### 3.9.12 尋找與取代（v1.0.39）
- 入口：Ctrl+F（打字中不搶；已加進 `RESERVED`，連同 F3、Shift+F3）。尋找列 `#findBar` 浮在 `#vwrap` 右上角；Enter／Shift+Enter、F3、〔▲〕〔▼〕上下筆，Esc 關閉（輸入框裡的按鍵不會觸發程式的快速鍵）。選項 `FIND.opts`（`case`、`word`、`width`、`scans`）存在 `pdfeditor.find.v1`。
- **一頁的行** `findLines(i)`：`pageTextItems` → `lineOf` → `joinRowPieces`，和「修改原文」編輯的行一樣；每段（`at`）記得它的字在行文字裡的位置。跨過行尾的比對見 3.9.80。比對用 `normFind`（全形英數→半形、小寫；長度不變，所以位置對得上），全字相符用 `wordCh`（中文字不算字元邊界）。標示框 `pieceBox`：依字在 sans-serif 裡的寬度比例（`textFrac`）放在那段文字的框裡，依閱讀方向（直書、轉向）。
- `searchDoc()`：先找有文字的頁，再（勾「掃描頁」時）逐頁辨識沒有文字的頁（`ocrLines`：整頁 `ocrImage`＋`ocrWorker('eng+chi_tra')`＋`ocrSymbols`，每個字有自己的框；依文件與頁面物件記住，修改別處不用重讀）。每次修改、換分頁（`mountDoc`）後重找；目前那筆盡量維持，否則從目前頁往後第一筆。標示畫在每頁的 `.ovl`（`paintFindPage`，`ensureOverlay` 也會畫）。
- 「搜尋」分頁（`#p-find`，`buildFindPanel`）：依頁列出每一筆與它的那一行，點一下就是目前那筆。
- **取代**（`replaceHits(list, repl)`）：依行分組（本程式的文字區塊以整塊分組），原本的文字整行照修改原文重寫（`pageTextEdit` 是從 `editPageText` 抽出的「行→runs、U、錨點、顏色」，`commitPageTextEdit` 拆成 `preparePageText`（字型、檢查，在 `mutate` 外）與 `applyPageText`（拿掉、寫回，在 `mutate` 裡）），本程式的區塊改 `rt.lines` 後整塊重寫（格式保留）；符合處用 `placesIn` 對到 runs 的位置（文字不同時依第幾個符合處對），`replaceInLine` 從後面往前換，新字用符合處開頭那段的樣式。全部在一次 `mutate` 裡，一個復原步驟；掃描頁的跳過並提示。〔取代〕後到取代後文字之後的下一筆（`FIND.after`：同一條基線上 `s` 之後，否則下一行；取代的字裡又有要找的字也會往下走）；Enter 取代時焦點留在取代框，按按鈕時焦點在按鈕上（Ctrl+Z 復原的是文件；在輸入框裡 Ctrl+Z 是輸入框自己的復原）。
- 結果只屬於找到它們的那一版文件：`mountDoc`（每次修改、換分頁）一進來就清掉結果與標示（記住目前那筆的位置 `FIND.keep`）再重找；`showWelcome` 關掉尋找列。取代只在 `FIND.done === findKey()`（這一版已找完）時做，同時只做一個（`REPLACING`）。
- 取代前用 `pageSample(i)` 取得那一頁的畫面（畫面外的頁先畫一張），讀顏色、讓 pdf.js 載入字型（`commonObjs` 要畫過才有），所以畫面外的頁換完仍是原本的顏色與粗斜體。
- 本程式的區塊裡有一樣的兩行：先看行的位置（略過空行），再找還沒用過、文字相同的行。
- 掃描檔上看不見的文字層（render mode 3／7，`textRunsOf`＋`runBox`／`boxShare`，`removePageText` 也改用這兩個）：找得到、標「辨識」，不取代。
- 掃描頁的辨識用自己的 Tesseract worker（`findWorker`，關掉尋找列時結束），和「文字辨識」工具互不干擾。
- v1.0.49 的修正：
  - 取代：`mutate` 的函式可以回傳 `{label}`，復原步驟用真正改了的處數。改不了的（例如在表單物件裡、整行變空而拿不掉的字）不算，並說是第幾頁幾處；一處都沒改就不留復原步驟。
  - 按鍵：尋找框與取代框不攔 Ctrl+S／O／P（`progKey`），有視窗開著時不處理按鍵；取代框裡 F3、Shift+F3、Ctrl+F 照常有用；其他輸入框（不是文字方塊、便利貼）裡按 Ctrl+F、F3 也有用。
  - 全形＝半形＋全字相符：全形英數字算字母（`wordCh`）。
  - 尋找列關掉時，「搜尋」分頁顯示怎麼搜尋，不留舊清單。
  - 同一個提示同時只顯示一次（`toast`：新的取代舊的，時間重新算）。
  - 從尋找框開出的視窗（例如 Ctrl+P）拿走焦點，打字不會進到底下的尋找框（`openModal`）。
  - `replaceNow(…, {report})` 回報真正改了的頁與改不了的處數，Claude 的 `pdf_replace` 只列改了的頁並說哪一頁有幾處無法取代；`applyPageText(…, {quiet})` 讓呼叫的地方自己說明。
  - 掃描頁辨識：
    - 快取鍵含旋轉與大小，轉過的頁會重新辨識。
    - 空白頁不送辨識（`blankImage`）。
    - 辨識中的進度留在標籤上（`FIND.scanNote`），〔停止辨識〕（`data-fa="stopocr"`，按下後顯示「停止中…」）做完手上那一頁就停，標籤說「還有 N 頁掃描頁沒辨識」。停止後，同一個搜尋（修改文件後重新搜尋也算）只用已經辨識好的頁，改了搜尋的字或選項才再辨識（`FIND.ocrStopped`、`ocrLines(i, {cachedOnly})`）。
    - 空白頁的判斷用四分之一大小、高品質縮小的圖，只有一個小頁碼的掃描頁也會辨識。
    - 快取只看頁面、旋轉與大小：掃描頁上加了註解或換了圖片，要重新開啟文件才會重新辨識。
  - 行快取：上限是頁數的兩倍（至少 400），超過時先丟舊版本的，長文件搜尋到一半不會整個清掉。

### 3.9.13 從網址開啟（v1.0.40）
- 入口：工具列「開啟」是分段按鈕 `ACTION_MENUS.openm`（〔開啟檔案…〕〔從網址開啟…〕；`FIXED_MENUS`：按鈕本體永遠是開啟檔案，不記上次用的）、Ctrl+Shift+O（`RESERVED`）、歡迎畫面的〔從網址開啟〕、把瀏覽器裡的連結（`text/uri-list`，沒有檔案時）拖進視窗。
- `openUrlDialog(url?, {auto})`：輸入框（剪貼簿裡是 http／https 網址就先填好，經主程式 `app:clipboard-text` 讀；主程式只把網址交給畫面，別的文字一律回空字串）、進度（`url:progress`）、〔取消〕停止下載；關掉視窗（Esc、點遮罩）也會停（`alive`，之後不會開出分頁），而且立刻清掉 `URLJOB`：馬上再開的視窗不用等舊的下載收尾（舊的下載結束時只清自己的 `URLJOB`）。成功就在忙碌提示下 `openInNewTab(bytes, name, null)`（沒有原檔，存檔時選位置；要密碼的 PDF 說要密碼）。錯誤訊息 `urlWhy` 都是中文：401／403 說要先在瀏覽器登入並下載、404 說找不到、網路錯誤依 `ERR_…` 代碼對照（找不到網站、沒有網路、網路剛改變、被系統管理員或防火牆擋住、憑證、Proxy、轉址太多、連不上；其他是「下載失敗（代碼：…）」），不顯示 Chromium 的原文（裡面可能有網址）。進度 `urlProgressText`：壓縮傳送時（收到的比 Content-Length 多）只顯示已收到的量。
- 主程式 `url:fetch(id, url)`：`net.fetch`（Chromium 網路：轉址、Proxy、憑證），只收 http／https（轉址後的網址也要是），網址裡有帳號密碼就不下載（`why:'creds'`），上限 500 MB，60 秒沒有資料就停，開頭 1 KB 要有 `%PDF`。提早結束（狀態不是 2xx、太大）時 `ctl.abort` 立刻關掉連線。知道大小又沒有壓縮時，預先配置一塊記憶體邊收邊放，不再最後合併一次。錯誤只回 `ERR_…` 代碼（`code`）。檔名 `urlFileName`：`filename*=UTF-8''…`、`filename="…"`（`headerName`：Chromium 給的是 UTF-8 位元組、一個字元一個位元組，轉回 UTF-8；不是 UTF-8 的位元組（Latin-1、Big5 的檔名）在路上已經變成 U+FFFD、原本的位元組拿不回來，這種名稱當作沒有；`%E4…` 與 RFC 2047 的 `=?UTF-8?B?…?=`／`Q` 照瀏覽器的方式解開）、否則網址最後一段；清理後是空的（例如 `...`）或只剩 `.pdf` 也當作沒有。一律 `.pdf`、`safeName`。`url:cancel(id)` 中止。
- 一次只會有一個「從網址開啟」：`URLOPEN`（視窗開著或正在開）或已有其他視窗開著（`#mask` 有 `show`，例如列印、設定、匯出）時，拖進來的連結不處理，提示「請先關掉目前的視窗，再拖入連結」；再按一次 Ctrl+Shift+O 也不會開第二個（`openUrlDialog` 包住 `urlDialog`）。Ctrl+Shift+O 是 v1.0.40 才保留的快捷鍵：以前自訂在這個鍵上的動作，啟動時會被取消並提示一次（`isReserved`）。
- 測試 `open-url.mjs` 在測試裡開本機 HTTP 伺服器（轉址、中文檔名（`filename*` 與原始 UTF-8 的 `filename="…"`）、非法字元、網址裡的 %E5…、沒有副檔名、HTML、404、慢慢送、超過 500 MB、下載中或其他視窗開著時拖入連結）；第 4 部分（v1.0.48）：Latin-1／Big5 與只有點的檔名、401、連不上、網址有密碼、提早結束時立刻關連線、壓縮時的進度、剪貼簿只交網址、開啟時的忙碌提示、要密碼的 PDF、Esc 後馬上再開、連按兩次 Ctrl+Shift+O、跟內建重複的自訂快捷鍵。測試結束時把剪貼簿還原。

### 3.9.14 連結工具（v1.0.41）
- 入口：「註解」群組的〔插入圖片〕改成分段按鈕 `ACTION_MENUS.insert`（〔插入圖片…〕`{tool:'image'}`、〔連結〕`{tool:'link'}`）；工具名 `link`，`HINTS.link`。
- 建立：`startLinkDraw(i, e)` 拖曳一個框（小於 4 pt 不算）→ `openLinkDialog(i, {box})`。修改：連結工具下點一下 `.lnk` → `openLinkDialog(i, {link})`（多〔刪除連結〕）；在 `.lnk` 裡按下後拖曳超過 4 px，就從那裡畫一個新的連結（`startLinkDraw`），不會打開舊的。找連結用 `linkRef`：先用物件編號，直接寫在 /Annots 裡的字典（沒有編號）用框找到（同一個框有好幾個時，選目的地相符的，否則選上面那個），再登記成間接物件放回原位，所以也能修改、刪除；找不到就提示。都是一次 `mutate`：「已建立連結」「已修改連結」「已刪除連結」。網址沒有 `scheme:` 就補 `https://`，只收 http、https；頁碼 1～N；郵件寫成 `mailto:`。寫進 PDF 的網址只有可列印的 ASCII（中文、空白等由 `new URL().href`／`pctNonAscii` 轉成 %XX），而且 `\ ( )` 要跳脫（`uriString`）：pdf-lib 的 `PDFString.of` 不會跳脫，不成對的 `)` 會弄壞整個註解。
- 別的程式做的其他種類連結（連到別的檔案 GoToR、Launch、JavaScript、Named、相對網址、ftp…）：視窗的「連到」多一個「其他（保持原樣）」並顯示原本的目的地，〔儲存〕要等使用者改了東西才能按；只改外觀時目的地不動。提示「其他連結：…」，Ctrl＋點提示「這個連結不能開啟」（沒有網址的是「這種連結不支援」）。
- 寫法：標準的 `/Subtype /Link`。`linkTarget`：網址與郵件 `/A <</S /URI /URI (…)>>`，本文件的頁面 `/Dest [頁 /Fit]`。`linkLook`：不顯示框 `/Border [0 0 0]`；細藍框 `/Border [0 0 1]`、`/C [0 0 1]`，再畫一個 1 pt 藍框的 `/AP`（`formAP`，旋轉頁也對），因為 pdf.js（本程式）和 Edge／Chrome 只畫有外觀的連結。連結不設 `/F 4`（列印旗標），所以框跟 Acrobat 一樣只在螢幕上，不會印出來。修改時外觀沒有改就不動 `/Border`、`/BS`、`/C`、`/AP`（別的程式做的紅框連結改了目的地還是紅框）；改了外觀就連 `/BS` 一起換掉（pdf.js 和 Acrobat 都以 `/BS` 為準）。目的地一律換成上面的寫法（命名目的地也是）。
- 讀取：`pageLinks(i)`（每份文件一個 `S.linkCache`（在 `DOC_KEYS` 裡，跟 `annCache` 一樣文件一換就清空）：頁 → `{p: promise, now: 結果}`；不要改成有上限、會整個清掉的快取，否則已經畫好的頁面 Ctrl＋點會失效）：pdf.js `getAnnotations` 的 Link → 框（畫面座標，`vp1`）、`url`（檔案裡寫的原文 `unsafeUrl`，顯示與修改用）、`href`（pdf.js 檢查過的 `url`，開啟用）、目的頁（命名目的地用 `getDestination`，再 `getPageIndex`）、外觀（框寬 > 0、`/C` 是藍色而且有外觀 `hasAppearance` 才是本程式畫的「細藍框」；別的框是 `other`，視窗顯示「維持原樣」，不改外觀就不動它）。換目的地時連 `/PA`（舊的網址）一起刪掉。`linkText(l)`：「開啟網址：…」「跳到第 N 頁」「寄信給：…」。
- 顯示：`ensureOverlay` 每一頁都讀 `pageLinks`（這樣 Ctrl＋點才知道哪裡有連結），並為每個連結放一個 `.lnk`（`title` 是 `linkText`），CSS 只在 `.tool-link` 時顯示，其他工具下不擋任何東西。
- Ctrl＋點（Mac 是 ⌘）：`pagesEl` 的 capture `pointerdown`，點在 `S.linkCache` 裡某個連結的框內（重疊時取面積最小的）→ `followLink`：頁面連結 `scrollToPage`；網址只開 http、https、mailto（主程式 `app:open-external` 也只放行這三種，其他提示「這個連結不能開啟」）；http、https 先問「要在瀏覽器開啟這個網址嗎？」（`#lnkOpen`）。這次按下產生的 click 會被吃掉，底下的物件不會反應；下一次按下、按了別的鍵或 2 秒後就不再吃（按住 Ctrl 時重複送出的 keydown 和修飾鍵不算；按下後拖走沒有 click 時，不會吃掉之後真正的點擊）。修改後頁面的連結還沒重新讀好時，Ctrl＋點先等 `pageLinks(i)` 再決定；讀不到連結的頁面算是沒有連結。問題視窗裡太長的網址只顯示前 500 字並加「…」。點在文字編輯區、輸入框、按鈕上不處理。
- 測試 `links.mjs`：3 頁（第 2 頁 /Rotate 90；第 3 頁有別的程式做的命名目的地連結，壓在一個矩形上）：建立網址／頁面／郵件連結、頁碼超出範圍、旋轉頁的位置、細藍框畫得出來而且框內不變；`.lnk` 與提示、修改（換網址、改外觀）、刪除與復原、修改命名目的地的連結（外觀不動）、連結工具與選取工具下 Ctrl＋點（攔下主程式的 `shell.openExternal`）、選取工具下點到連結底下的矩形；審查後補的：網址含不成對的 `)`、中文電子郵件、別的程式用 `/BS` 畫的紅框（改目的地保留、改成不顯示框就拿掉）、連到別的檔案的連結（其他種類、保持原樣）、210 頁的文件每頁都看過之後 Ctrl＋點第 1 頁。
  - 第 4 部分（v1.0.48）：直接寫在 /Annots 的連結可以修改、刪除；別的程式的框（沒有外觀）是「維持原樣」；換目的地拿掉 /PA；從連結裡拖曳畫新的連結；JavaScript 連結不執行並說明；網址先問、〔取消〕不開；Ctrl＋按下後拖走，下一次點擊照常；修改後馬上 Ctrl＋點仍然跟隨連結。

### 3.9.15 轉存 Word（v1.0.42）
- 入口：「輸出」分段按鈕 `ACTION_MENUS.output` 的〔轉存 Word〕（選單上顯示「轉存成可編輯的 Word 檔（.docx）…」），`openWordDialog()`。視窗：頁面（全部／指定範圍，`parseRange`）、轉換方式（`#wdHow`：用 Microsoft Word 轉換／程式內建轉換；`word:detect` 找不到 Word 時第一項停用）、掃描頁先做文字辨識（`#wdOcr`，只有內建轉換用）。〔轉存〕→ 先 `file:choose-save` 選位置（不能選原本的 PDF）→ 才轉換，進度在 `#wdSt`；轉換中設 `S.exporting`，按 Esc 或點視窗外面都不會關閉視窗。〔取消〕立刻顯示「取消中…」，在頁與頁之間停（Word 轉換時結束 PowerShell 和它開的 Word）；Word 已經轉好才收到取消，就照實說「按取消時 Word 已經轉好了」；內建轉換寫檔時顯示「存檔中…」，這時按取消也照實說「按取消時已經轉好了」。完成後按鈕變〔開啟〕（`app:open-path`）〔關閉〕；有沒轉進去的註解（沒有外觀），完成訊息會說有幾個。Word 失敗時自動改選內建轉換，再按一次〔轉存〕。但 .docx 被 Word 開著或不能寫入時，只說明原因，不改轉換方式：Word 轉換回 `why:'locked'`，內建轉換寫檔遇到 EBUSY／EPERM／EACCES／EISDIR／EROFS 也一樣（`lockedDocx`；`file:write` 失敗時也刪掉 `.pdfeditor-tmp`）。轉換用過掃描頁辨識、尋找列又沒開著，就放掉辨識程式（`dropFindWorker`，`closeFind` 也用它）。
- `flattenForExport(pages, {realText})`：在 `S.bytes` 的副本上，先拿掉隱藏圖層上的頁面內容（`stripHiddenContent`：`BDC /OC /名稱 … EMC`，圖層關閉以 `/OCProperties /D` 為準，`ocgsOff`；OCMD 要全部關閉才算），Word 用時再拿掉修改原文藏起來的舊字（`dropHiddenOriginals`：`/PDFE_Hide` 裡的字用 `removePageText` 的 `pick` 換成只留寬度的 TJ，因為 Word 會讀看不見的字）；然後依 /Annots 的疊放順序，把看得見的註解依 PDF 規格 12.5.5（外觀的 BBox 經 /Matrix 對到 /Rect）畫進頁面內容（`/PDFEFlat<頁>_<序>`，頁面可能共用資源所以名字要不同；`appendPageOps` 不管 /Contents 是一個串流還是陣列都接得上——修改原文的 `writePageText` 會把它變成一個串流），刪掉 /Annots；便利貼、連結、Popup、隱藏的（/F 2、32）、隱藏圖層上的不轉。**文字方塊在這個程式裡是「文字的圖片」**（/AP 是影像，文字在 `PDFE_RT`），所以不畫圖片：內建轉換時把文字交給轉換器（`boxes`，每頁一組 {rect, lines}；別的程式做的用 /Contents、/DA 的字級）；Word 轉換時（`realText`）用修改原文的 `writePageText` 寫成真正的文字（`realTextBox`；轉向、直書、字型裡沒有的字就退回畫圖片）。沒有外觀（沒有 /AP /N）又有面積的註解不轉，算進 `skipped`，例如其他程式的螢光筆、等 NeedAppearances 的表單欄位。回傳 `{bytes, boxes, skipped}`；文件本身不動、不進復原。只轉部分頁面時，`trimCopy` 會整理副本，大檔案的一頁不會做出很大的副本：
  - 拿掉目錄、表單、結構樹、Names、Dests、OpenAction、AA、Threads；留下的頁面也拿掉 /B（文章串）和 /AA（頁面動作）。
  - 再刪掉 `reachableRefs` 找不到的物件。
  - 加密或有讀不懂的物件時不整理。
- 內建轉換（`builtinDocx` → 每頁 `wordSection`）：pdf.js 讀副本。`wordItems`（`getTextContent` 含標記內容，`PDFE_Hide` 裡的字不要；先 `getOperatorList` 讓 `commonObjs` 有字型名稱與粗斜體）→ `wordCut`（在**組成行之前**用字塊做 XY 切割：一區至少三行高、往下整區都空 0.9 em 以上就是欄間，先切欄、左欄先；不然切最寬的上下空隙；每塊記住所在的區 `reg`（一欄一區）和欄的左邊 `col`）→ `wordLines`（同一區、高度重疊一半以上的字塊是一行，由左到右；字之間有空隙加空白，中文之間不加；比本行小又往上提的字塊是上標 `vertAlign`）→ `wordParagraphs`（字級、行距、左邊對齊（或首行縮排）、粗細相同，而且上一行寫到同區同字級各行的右邊界（4 em 內）才接成一段——清單、標題、地址這種短行不會被接起來；行尾連字號接小寫字母就拿掉）→ 對齊（單行置中／靠右）、段前距（跟上一段的距離）、縮排（從所在欄的左邊算）、首行縮排 `w:firstLine`、行距（atLeast 基線距離）。字型 `wordFonts(name)`：細明體、標楷體、正黑體、Times New Roman、Arial…，認不得就交給 Word 的預設（Calibri／新細明體）。
- 圖片：`imageBoxesOf(ops, vt, W, H)`（從 `detectImages` 拆出來，兩邊共用）→ 把副本那一頁畫成 144 dpi（`wordRender`）裁切成 PNG（`wordCrop`），依位置插在段落之間，太大就縮到版面內。佔頁面 60% 以上的圖片，看頁面畫出來的字（`textGlyphs`；繪製模式 3、7 是看不見的字）：看不見的字比看得見的多 → 已經做過辨識的掃描檔，用那層字、底圖不放（不然字出現兩次）；看得見的字不到 30 個（頁碼、戳記）→ 掃描頁，那幾個字不另外轉（都在圖裡），勾文字辨識就 `wordOcrLines`（跟尋找的掃描頁辨識一樣：300 dpi、留白邊、Tesseract `findWorker`），辨識不到 5 個字（照片）就保留整頁圖片，不勾就整頁一張圖；字很多 → 一般頁面上的大圖，圖和字都留。
- .docx：`docxBytes(sections)` 寫 OOXML（每頁一個分節，頁面大小與方向、邊界從內容位置算，夾在 18～72 pt），用 `makeZip`（現在可以 `deflate`，pako 1.0.11 改成直接相依）打包；`DOCX_MIME`。
- Word 轉換（`word.js`，`main.js` 用它；打包清單 `build.files` 要有 `word.js`，`npm run check` 也檢查它）：`word:detect` → `wordVersion`（讀 `HKCR\Word.Application\CurVer`，15 以上才有 PDF 轉換）。`word:convert(id, pdf, out)`（`out` 必須是這次用 `file:choose-save` 選的）→ `convertWithWord`：先看是不是已經取消。目標檔不能寫（`targetLocked`：被 Word 開著、唯讀、是資料夾）就回 `why:'locked'`，不叫 Word。清掉一小時以前留下的 `pdfe-word-*` 暫存資料夾（`sweepTemp`；Word 沒能關掉時，資料夾會刪不掉）。記下 `HKCU\Software\Microsoft\Office\<版本>.0\Word\Options\DisableConvertPdfWarning` 原本的值、設成 1；副本寫到暫存資料夾，`powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File convert.ps1`（`WORD_PS`），路徑用環境變數 `PDFE_IN`／`PDFE_OUT` 傳；腳本 `Documents.Open($in, $false, $true, $false)`、`SaveAs2($out, 16)`、`finally` 一定 `Quit`；成功印 `PDFE_OK`，失敗印 `PDFE_ERR:訊息`（UTF-8）。Word 寫到暫存資料夾，成功才複製到使用者選的位置（這時檔案被鎖也回 `locked`）。不管成功、失敗、取消、逾時，主程式的 `finally` 都會把那個設定還原（PowerShell 被結束時它自己的 finally 不會跑）並刪掉暫存資料夾。10 分鐘逾時；取消或逾時用 `stopWord` 結束這次開的 Word（命令列有 Automation、開始時間在這次之後的 WINWORD.EXE）。所有要執行的程式都經過 `run(file, args, opts)`，所以 `tests/e2e/word-main.mjs` 能在 Linux 上用假的 `run` 測這些步驟。`app:open-path` 只開這次用 `file:choose-save` 選的 .docx。
- **真正的 Word 轉換還沒有在 Windows 實機上確認過**（開發環境是 Linux、沒有 Word，測試把 `word:*` 換成假的）。要確認：有 Word 的電腦上預設選 Word、轉換時不跳出 Word 視窗或詢問、中文路徑、取消後工作管理員裡沒有殘留的 WINWORD.EXE、Word 的「將 PDF 轉換成 Word」提示設定轉完後跟原本一樣。
- 測試 `word.mjs`：第 1 部分（標題、寫滿整行的英文與中文段落、拖進來的圖片、橫向頁、轉向頁上紅色加底線的文字方塊、OOXML 子元素順序、文件不變、`openPath` 不開其他檔案）；第 2 部分（圖片位置、掃描頁辨識與不辨識、已有文字層的掃描頁、只有頁碼的掃描頁、沒有字的照片、字型對應、200 頁轉換中取消、雙欄（欄間 12 pt、同一條基線格）與註腳上標、清單、單行段落與首行縮排的段落、隱藏圖層上的字）；第 3 部分（主程式的 `word:detect`／`word:convert`／`app:open-path` 換成假的：選 Word、送出的 PDF 只有選的頁面、沒有註解、兩個文字方塊（一個跟圖片同頁）是真正的文字、取代過的字只剩新的、〔開啟〕、Word 失敗改用內建、`WORD_PS` 的內容）。`word-main.mjs`：`word.js` 的成功、取消、逾時、失敗、開始前取消，設定都還原、暫存資料夾刪掉、打包清單有 `word.js`。
  - 第 4 部分（v1.0.47）：
    - 轉換中按 Esc 或點視窗外面不會關閉；〔取消〕立刻顯示「取消中」。
    - 晚到的取消。
    - .docx 被鎖；內建轉換寫不進去（不留暫存檔）。
    - 沒有外觀的註解數。
    - 只轉一頁時，副本不帶別頁的大圖。
  - 第 2 部分也檢查轉換後辨識程式已經放掉。
  - `word-main.mjs` 也測：
    - 目標被鎖：轉換前、轉換中。
    - 一小時以前的暫存資料夾。
  - `window.__pdfapp.flatten`、`wordFonts`、`findWorker`、`wordJob` 是測試用的鉤子。

### 3.9.16 Claude 增益集（v1.0.43）
- 做法：Claude 桌面版的擴充功能（`.mcpb`，MCP Bundle，manifest 0.3）。PDF 工作台「設定 → Claude」打開〔允許 Claude 使用 PDF 工作台〕後，主程式開一個本機連線（`claude.js` 的 `createBridge`：只聽 127.0.0.1，從 47613 起找空的連接埠，`POST /v1/call {tool, args}`、`X-PDFE-Key` 標頭帶金鑰（`timingSafeEqual`），有 `Origin` 標頭（網頁發的）或 Host 不是本機就拒絕，關閉時金鑰當作空的、一律拒絕）。設定存在 `userData/claude.json`（權限 600，只有自己讀得到；enabled、48 個十六進位字的金鑰、port；平常的連接埠被占用時改用下一個並記下來，裝好的擴充功能重開後還連得到）。設定頁顯示金鑰（〔複製〕）；〔重新產生金鑰〕要按第二次才會換，換了以後裝好的擴充功能要把新金鑰貼到它的設定裡，或移除後重新儲存安裝。打包清單 `build.files` 要有 `claude.js`；`npm run check` 也檢查它和 `app/claude/server/index.js`。
- 擴充功能：〔儲存 Claude 擴充功能…〕（`saveClaudeMcpb`）用 `makeZip` 打包 `manifest.json`、`server/index.js`、`server/tools.json`（都從 `app/claude/server/` 讀）。manifest 的 `mcp_config` 是 `node ${__dirname}/server/index.js`，環境變數 `PDFE_PORT`／`PDFE_KEY` 來自 `${user_config.port}`／`${user_config.key}`，兩個 user_config 的預設值就是現在的連接埠和金鑰（金鑰 `sensitive`），所以安裝時不用打字。
- MCP 伺服器（`app/claude/server/index.js`，Claude 桌面版用自己內建的 Node 執行，沒有相依套件）：stdio、JSON-RPC 2.0 一行一則；`initialize`（protocolVersion 2025-06-18／2025-03-26／2024-11-05，對方要哪個就回哪個）、`tools/list`（`tools.json` 的 14 個工具；每個工具有 `annotations`：讀取的是 `readOnlyHint`，`pdf_replace`、`pdf_delete_pages` 是 `destructiveHint`，給 Claude 桌面版的權限詢問用）、`tools/call`（轉給本機連線，結果變成 `content` 文字，錯誤時 `isError`）、`ping`；JSON-RPC batch（陣列）回 -32600。連不上、金鑰錯、逾時都回清楚的中文說明。
- 呼叫的路線：主程式收到 → `claude:call`（id、工具、參數）送到畫面 → `runClaudeTool` → `CLAUDE_TOOLS[工具]` → `claude:result` 回主程式（170 秒沒回就回「太久沒有完成」；畫面重新載入（`did-start-loading`）或當掉（`render-process-gone`）時，`dropClaudeCalls` 立刻回覆所有等著的呼叫。畫面還在載入（`pageLoading`，到 `did-stop-loading` 或 `renderer-ready`）或已經當掉（`pageGone`）時，新的呼叫立刻回說明，不會送到沒有在聽的畫面）。呼叫一個一個照順序做（`CL_QUEUE`；同時兩個會從同一份文件開始改，其中一個的修改會不見）。會修改的工具（`CL_EDIT`）在 `clBusy()`——有視窗開著、另存新檔視窗還開著（`CL_SAVING`）、程式正在處理（`#busy`）、正在編輯文字方塊或便利貼、正在畫筆畫或多邊形——時回「PDF 工作台正在忙」（`pdf_go_to_page` 也算，單頁檢視時跳頁會讓正在編輯的方塊跑掉）。`mutate()` 沒有完成（例如數位簽署過的文件使用者按了取消）時回錯誤（`clDone`），不會說已經改好。頁碼範圍裡每個數字都要在 1～N（`clPages` 先檢查再交給 `parseRange`，不會悄悄截掉，也不會把巨大的範圍逐頁跑）。`pdf_open` 只收這台電腦上的完整路徑（不收網路位置與相對路徑），讀檔時不把資料夾加進可寫入的清單（`file:read` 的 `quiet`）。頁碼從 1 開始（`clPage`／`clPages` 用 `parseRange`），位置從頁面左上角算、單位 pt（`clCoord` 讓放上去的東西留在頁面內）。
- 工具：`pdf_status`（每個分頁的名稱、頁數、有沒有未存的修改，目前文件每頁的大小與目前的頁；沒有文件時說要先開）、`pdf_open`（.pdf 路徑，用 `DESK.readFile` 讀、`openFile(…, {rethrow:true})` 開在新分頁；成功與否用 `samePath` 比對完整路徑（Windows 路徑不分大小寫、`/` 等於 `\`，所以 `C:/a.pdf` 和 `C:\a.pdf` 不會開兩次）；要密碼的檔案說要密碼）、`pdf_read_text`（`findLines`，最多 50 頁、10 萬字）、`pdf_find`／`pdf_replace`／`pdf_highlight`（`clSearch`：跟尋找一樣的比對，取代用 `replaceNow(list, repl, o, q, {prefix:'Claude：'})`，回覆只列真的取代了的頁，掃描頁上不能取代的幾處另外說；`pdf_replace`、`pdf_highlight` 搜尋完會再看一次 `clBusy()`，使用者在搜尋時開始編輯，就回「正在忙」，不會把使用者正在打的文字方塊收掉，標示用 `highlightAnnot` 一次 `mutate`）、`pdf_add_text`（`renderTextBox` + `textBoxFields`，跟文字方塊工具做的一樣；太長的行用 `wrapText` 換行，寬度是到頁面右邊 12 pt（`width` 比較小就用 `width`）；x 在頁面最右邊時，用十個字寬換行再往左移，方塊不超出頁面）、`pdf_add_note`（`createNote`）、`pdf_rotate_pages`、`pdf_delete_pages`（至少留一頁）、`pdf_insert_blank_page`（跟前一頁一樣大、一樣轉向）、`pdf_go_to_page`、`pdf_undo`（只復原 Claude 做的修改：Claude 的工具改文件都用 `clMutate`（`mutate(…, {by:'claude'})`；`createNote`、`replaceNow` 也把 `by` 傳下去），復原步驟記 `by:'claude'`。Claude 的呼叫進行中，使用者自己做的修改仍然是使用者的。上一步是使用者做的就不復原，並說明）、`pdf_save_as`（`saveAsNew`，跳出另存新檔視窗；150 秒還沒選好就先回覆）。每個修改一個復原步驟，提示文字以「Claude：」開頭，畫面跳到改的那一頁。
- 安裝步驟（設定頁裡也有）：1. 安裝並登入 Claude 桌面版。2. PDF 工作台「設定 → Claude」打開允許。3. 按〔儲存 Claude 擴充功能…〕存出「PDF 工作台.mcpb」。4. 雙擊這個檔案（或在 Claude 的「設定 → 擴充功能 → 進階設定 → 安裝擴充功能…」選它）→〔安裝〕。5. 在 Claude 的對話裡說要做的事；用的時候 PDF 工作台要開著。
- **還沒有在真正的 Claude 桌面版上安裝過**（開發環境沒有 Claude 桌面版）：測試用 Node 執行擴充功能的伺服器、透過 stdio 對真正的程式說 MCP。要在使用者的電腦上確認：雙擊 .mcpb 能安裝、擴充功能設定頁顯示連接埠與金鑰、Claude 能列出 14 個工具並呼叫成功。
- 設定頁開著時每 2 秒更新狀態（`CL_POLL`）；最後一次呼叫在 10 分鐘內就顯示「Claude 已連線」。
- 測試 `claude.mjs`：第 1 部分（設定頁、.mcpb 內容、MCP 交握與工具清單、狀態、讀文字、跳頁、本機連線拒絕沒有金鑰／錯的金鑰／網頁、重新產生金鑰、關閉）；第 2 部分（找、取代、螢光筆、文字方塊、便利貼、復原、忙碌時拒絕、頁碼超出）；第 3 部分（旋轉、加空白頁、刪除頁、不能刪光、另存新檔、沒有文件、開檔（中文與空白的路徑）、不是 PDF、找不到檔案）；第 5 部分（v1.0.47：claude.json 權限、Host 檢查、batch、annotations、設定頁顯示已連線、取代跳過掃描頁與「Claude：」提示、只復原 Claude 的修改、長行換行、負座標與空字串、編輯文字方塊時跳頁、要密碼與壞掉的同名檔、重新載入時等著的呼叫）。測試出錯時 `process.on('exit')` 會結束 Electron。

### 3.9.17 插入其他 PDF：PDF 包、XFA、「限制編輯」的加密檔（v1.0.44）
- 使用者回報（2026-11-12）：插入「承攬商施工前必備檢核資料.pdf」時只有「共 1 頁」，預覽是一張空白的 Letter 頁。檔案沒拿到（使用者說「可以不用測試」），用自己做的檔案重現了兩種會這樣的情況：
  - **PDF 包**（目錄有 `/Collection`，真正的文件都是內嵌檔案，外面只有一張封面）。
  - **XFA 動態表單**（`/NeedsRendering true`，只有一張預留頁）。

  另外也查到：「限制編輯」的加密檔（只有權限密碼，不用密碼就能開）插入後頁面是白的或亂掉，直接開啟後每一個修改都失敗（「No password given」）。
- **`pdfcrypt.js`（主程式）**：`decryptPdf(bytes)` 用空白的開啟密碼解密，規則跟 pdf.js 4.10 的 `CipherTransformFactory` 一樣。
  - 支援：標準加密 V1/V2/V4/V5、R2–R6（RC4 40–128 位元、AES-128、AES-256）、StmF/StrF/EFF 加密篩選、Identity、`EncryptMetadata false`、物件串流（整個串流加密，所以先解密再讀出裡面的物件）。
  - 簽章字典的 `/Contents` 不解密（規格規定它沒有加密）。
  - 回傳下列其中一種：`plain`、`decrypted`（另外附上 `signed` 表示有沒有簽章）、`password`（需要開啟密碼）、`unsupported`（附原因）。
  - `signed` 的判斷（`isSigned`，v1.0.45）：解密完成後，所有物件（包括物件串流裡的，也找巢狀的字典）中有沒有簽章字典（有 `/ByteRange`，或 `/Type /Sig`、`/DocTimeStamp`）。欄位怎麼寫都認得出來，例如 `/FT` 寫在上層欄位、欄位直接寫在 `/Fields`、`/FT` 是參照、沒有 `/FT`。Reader 擴充功能的使用權限（`/Perms /UR3`、`/UR` 指到的簽章字典）不算，所以這種加密表單會解除限制編輯。
  - 輸入可以是 Uint8Array、Buffer、DataView、ArrayBuffer，都直接用（不複製）；其他東西回 `unsupported`。
  - 用 Node 的 crypto 計算 MD5、SHA-2、AES；RC4 是自己寫的。讀檔用 pdf-lib 的 `PDFParser`，但改寫 `parseIndirectObject`：照檔案順序記下每個物件，物件串流先留著；解密時也照同樣的順序，讓後面的版本蓋過前面的。
  - 「快速網頁檢視」（linearized）的檔：最後一個 xref 串流只有 `/Size`，`/Root /Encrypt /Info /ID` 在第一個 xref 串流裡。pdf-lib 會用後面的整個蓋掉前面的，所以要保留前面有、後面沒有的項目（不然整份會被當成沒加密）。
  - `/Length` 是另一個物件（`/Length 12 0 R`，Ghostscript、qpdf 的 QDF 都會這樣寫）：pdf-lib 找 `endstream` 決定結尾時，會把結尾的 CR 當成換行吃掉，但加密後的資料最後一個位元組可能剛好就是 CR（約 1/256），這樣 AES 會少一整塊、RC4 會少一個位元組。所以也改寫 `parseDictOrStream`：先跟 pdf.js 一樣保留到 `endstream` 為止，讀完全部物件後再套用真正的長度。長度物件在物件串流裡時，等解密完再截（AES 本來就會丟掉不滿一塊的尾巴）。
  - 解密在主程式裡，大檔不能卡住程式：讀取每 1000 個物件、解密每 300 個物件（物件串流以裡面的物件數計算）會讓出一次；存檔時不用物件串流（pdf-lib 判斷「每 N 個物件讓出一次」是看總數剛好是 N 的倍數，物件串流一次加好幾十，可能永遠碰不到）。3000 頁、1.8 萬個物件的檔，最久只卡約 30 ms。
  - pdf-lib 用 `pdf-lib/dist/pdf-lib.min.js`：安裝檔的 `build.files` 排除了 `node_modules/pdf-lib/cjs`。`pdf-decrypt.mjs` 會檢查 pdfcrypt.js 載入的檔案都有被打包。
  - IPC：`pdf:decrypt`，第一次用到時才 `require`。preload：`decryptPdf`。
- **畫面**：
  - `readablePdf(bytes)`：位元組裡沒有 `/Encrypt` 就直接當成一般檔案，不走 IPC。解密後用 `readsAlike` 跟原檔比對（pdf.js 讀到的頁數、前 20 頁的大小與轉向、第 1 頁的文字），不一樣就不用解密的版本，當作「不支援」。
  - `openInNewTab`：開檔、網址、Claude 的 `pdf_open`、附件〔開啟〕都走這裡，解密成功就用解密後的內容，並提示「這份 PDF 有「限制編輯」的保護：PDF 工作台已解除，修改後另存的新檔不會再有這個保護」。有簽章的不解密（開啟時不要悄悄讓簽章失效）。開啟 PDF 包時提示「這是 PDF 包：裡面的檔案在左側「附件」分頁」。
  - 附件分頁的 PDF（開頭有 `%PDF-`）多一個〔開啟〕（`openAttachment`）。
  - `mutate`：修改的結果打不開（`loadDoc` 失敗）時，退回去，不留復原步驟、不標成有修改、目前頁不變，並重新畫頁面（`loadDoc` 一開始會停掉正在畫的頁面）。文件真的還是加密的時候（pdf.js 的 `EncryptFilterName`；只看位元組裡有沒有 "/Encrypt" 會誤判）提示「這份 PDF 有加密保護，PDF 工作台無法修改它」。問的是修改開始時那份文件（分頁在處理中被關掉或切換也一樣），最多等 2 秒。
- **插入視窗**（`insertFromPdf`）：
  - 來源檔和它內嵌的 PDF 都用 `insertSource` 讀（先解密；無法解密的加密檔不能插入）。依序列出：先是本身的頁面，再來是附件（依檔名排序）。所有來源共用一個 pdf.js worker（`PDFWorker`；PDF 包裡有幾十個檔時才不會開幾十個 worker），視窗關掉後一起結束。
  - `pagePicker` 的 `groups` 為每個來源加一個段落標題（`.pp-group`，「檔名 · 第 a–b 頁」），頁碼接續編號。
  - 預設勾選：PDF 包勾選內嵌 PDF 的頁面（不含封面）；其他檔案勾選本身的頁面。
  - 不是 PDF、需要密碼、讀不到的附件寫在說明裡（「不能插入：…」）。
  - XFA 動態表單（pdf.js `IsXFAPresent` 加上 pdf-lib 讀到 `/NeedsRendering true`）：黃色的 `warn` 說明怎麼轉成一般 PDF（Adobe Reader →「列印」→「Microsoft Print to PDF」），預設不勾選。
  - 插入時從各自的來源 `copyPages`，依頁碼順序放進文件。
- 測試檔：`tests/e2e/fixtures/encrypted/*.pdf` 由同資料夾的 `make.py`（pikepdf／qpdf）產生，內容是兩頁文字、中文標題、便利貼、附件、XMP、表單欄位；只有 `r6-userpw` 需要密碼（secret）。要改測試檔時：`python3 -m pip install pikepdf`，然後執行 `make.py`。

### 3.9.18 開啟有數位簽章的 PDF、處理中的快捷鍵（v1.0.46）
- 開啟別人簽過的 PDF：`S.signed` 只在程式內簽署後才設定（之後修改前會先確認「此文件已數位簽署」），開啟的檔案沒有設定。所以 `mutate` 第一次成功修改這種文件後，會提示「這份文件有數位簽章，修改後簽章會失效。原檔不會被修改；按「復原」可以回到簽署時的內容。」（`'long'` 提示，6.5 秒）。
  - 每個分頁只提示一次：分頁狀態 `sigChecked`，放在 `DOC_KEYS`。
  - 判斷用 `signedDoc(doc)`，規則跟 `pdfcrypt.js` 的 `isSigned` 一樣：找到任何簽章字典就算，但排除 `/Perms /UR3`、`/UR`。
  - 另存前的清理（`pruneUnused`）兩個都看：`hasSignature`（只要有 `/Perms` 就算，因為重寫檔案也會讓 Reader 擴充功能失效）或 `signedDoc`（各種寫法的簽章欄位）。有任何一個，檔案就原樣另存，簽章不會被清理弄壞。
  - 在程式內簽署（`openDigiSign`）時，`S.signed` 或 `signedDoc` 任一成立，就先問「再次簽署」：簽署會重寫整份檔案，別人的簽章會失效（例如對方簽好的合約要再加簽）。
  - 用提示而不是確認視窗：原檔不會被改、可以復原，而且有人簽過的 PDF 常常只是拿來加註解。測試用的 `sample.pdf` 本身就是用程式簽署過的（第 24 號物件是 `/Sig`），改成確認視窗的話，所有修改它的測試都會被擋住。
- 還是加密的文件（有簽章所以開啟時沒有解密的「限制編輯」檔，或無法解密的檔）：`mutate` 讀進來看到 `doc.isEncrypted` 就停，提示「這份 PDF 有加密保護，PDF 工作台無法修改它」，不做白工。
- 程式正在處理時（`#busy` 顯示中，`isBusy()`）：
  - 快捷鍵處理（keydown）一律不處理，並取消 Ctrl／Alt 組合鍵、Tab、Delete 的預設動作。以前處理中按 Ctrl+W 會把正在修改的分頁關掉。
  - `switchTab`、`closeTab` 不做事。滑鼠按鍵設定與側鍵（app-command）、拖進視窗的檔案也一樣（拖進來的會提示稍後再拖）。
  - `openFile` 先 `whenIdle()`：從檔案總管開啟、第二個執行個體送來的檔案，會等目前的修改完成後再開。以前會在修改中途換分頁，修改就落到新開的分頁上。

### 3.9.19 文字方塊四角調整大小、字級輸入（v1.0.54）
- 字級是輸入框（`textBarHTML` 的 `input[data-tb="size"]`）：輸入數字按 Enter 套用（在 `#hint` 的 keydown 處理，所以輸入和目前顯示一樣的字級也會套用——反白的字級不一致時可以統一；之後焦點回到編輯器），Esc 放棄（`data-v` 放回原值），離開輸入框不套用。4～400、可以有小數點（`parseTBSize` 取到 0.1；全形數字、逗號、「13.」、「12pt」也讀得懂）；不是數字或超出範圍就放回原本的字級並提示。旁邊〔▾〕是常用字級（`showSizeMenu`，`TB_SIZES`）。文字方塊工具（反白的文字）、修改原文、選到的文字方塊（整塊套用）都是這一個。`currentTBStyle` 的字級也取到 0.1。
- 選到的文字方塊（FreeText）有四個角的把手，一律等比例（Shift 也一樣）。放開時 `scaleTextBox`：每段字級乘上比例（取到 0.1、4～400）、重畫圖片，對角不動（拉右下角時左上角不動，以此類推），仍然選著；可以復原。文字方塊的大小是跟著內容走的（不會自動換行），所以拉角是整個縮放，不是改框的大小。不是本程式做的文字方塊（`objKind` 不是 `textbox`）：`paintObjBar` 拿掉把手、提示只剩「拖曳移動」（`scaleTextBox` 也會擋下並說明）。
- 測試：`textbox-size.mjs`。

### 3.9.20 插入圖片：從網址（v1.0.55）
- 「插入 ▾」多一項〔從網址插入圖片…〕（`actions.imageUrl` → `imageUrlDialog`）：和「從網址開啟」共用 `urlDialog(pre, auto, kind)`，`kind = 'image'` 時標題、說明、按鈕〔下載〕不同；下載走主程式的 `url:fetch(id, url, 'image')`（Chromium 的網路、代理與憑證，最多 50 MB，60 秒沒資料就停，可以取消）。
- 主程式用前面的位元組判斷是不是圖片（`imageKind`：PNG、JPEG、GIF、WebP、BMP、SVG；網址或 Content-Type 說什麼不算），不是就回 `notimage`（「這個網址下載到的不是圖片…」）。檔名取網址最後一段，換成對的副檔名。
- 下載到的圖在畫面裡用 `loadImageFile`（`new File(...)`）讀；讀不出來視窗留著說明。成功後跟選檔案一樣：`PENDING_IMG`＋插入圖片工具，點一下或拖曳放置。
- 測試：`image-url.mjs`（本機網頁伺服器：PNG、沒有名稱與類型的 PNG、SVG、網頁、404）。

### 3.9.21 物件的複製、剪下、貼上（同一份的其他頁、其他分頁的檔案；v4.5.0）
- 選著物件（一個 `AS`，或一群 `MS`）時 Ctrl+C／Ctrl+X 複製／剪下物件（以前是複製頁面；沒選物件、或焦點在縮圖時仍是頁面）。單獨選著便利貼時照舊走 `copyNote`。物件列多一個〔⧉ 複製〕，群組列多〔複製〕。能不能複製看 `copyableAnn`（不是 `movableAnn`）：螢光筆、底線、刪除線這類不能拖曳的標註也能複製（貼上時 `QuadPoints` 跟著移），簽名欄位、表單欄位、Popup、連結不行。
- `copyObjects`：把每個註解字典 `clone` 後拿掉 `P`、`OC`、`Popup`、`IRT`、`Parent`、`StructParent`、`NM`，用 `PDFLib.PDFObjectCopier` 複製進一份小 PDF（`OBJ_CLIP.bytes`，連同外觀、圖片、字型等），所以來源分頁關掉也能貼。`destOut`／`destIn` 會把連到本文件頁面的連結（`Dest`／`A /D`）改記頁碼再接回，但連結物件現在選不到（`NO_MOVE`），所以實際上用不到，留給以後連結可以選取時用。每個物件記下來源頁的 `vp1.transform`（`vt`）。圖片、字型這類大的 stream 用 `bytesHash` 記在 `OBJ_CLIP.shared`，`OBJ_CLIP.placed`（WeakMap：分頁 → 小 PDF 物件編號 → 那份檔案裡的物件編號）記住它在每份檔案裡已經有的那一個。
- `pasteObjects`（Ctrl+V，`LAST_CLIP === 'objs'`）：滑鼠在頁面上就以滑鼠為中心貼在那一頁；不在頁面上就貼在目前頁的原位置（貼回同一份同一頁時每次錯開 12 pt）。位置用每個物件在目標頁的框計算（頁面大小、方向不同也對），整群留在頁面內。`addAnnotDict` 放進目前的圖層；便利貼補一個新的 Popup。一次修改一個復原步驟，貼上的物件會被選起來。目標頁轉的方向和來源頁不同時，`turnAnnotDict` 用 `T = vt × 目標頁 transform 的反矩陣` 把 `Rect`、各種點、外觀的 `Matrix`（轉過的物件連 `PDFE_Base`，再 `setTurn`）一起轉，畫面上大小和方向跟原本一樣。同一張圖、同一個字型再貼到已經有它的檔案（包括原本那份）時，預先放進 `copier.traversedObjects` 共用，不再多一份（先比對雜湊，復原後不見了就重新複製）。
- 貼上的物件保有 `PDFE`、`PDFE_RT`、外觀，所以樣式列、雙擊編輯文字方塊、換圖等都照常可以用。
- 測試：`object-copy.mjs`（跨頁、群組、文字方塊再編輯、另一個檔案、剪下、復原、圖層、螢光筆、轉 90° 的頁、同一張圖貼三次檔案不變大）；`align.mjs` 的微調後 Ctrl+C 改成複製物件。

### 3.9.22 插入的圖片做文字辨識（v4.6.0）
- 選到插入的圖片（物件列 `kind === 'image'`）時多一個〔辨識文字〕（`data-o="ocr"`）→ `readPictureText(ob)`：用圖片目前的框（夾在頁面內）呼叫 `readRegion(i, box, {image:true})`，直接走影像辨識（不先找 PDF 文字），結果在原本的文字辨識視窗，可以複製、看字型。
- 辨識的是頁面上那一塊畫出來的樣子（`ocrImage` → `renderRegion`，約 300 dpi），所以蓋在圖片上的東西也會一起讀；轉過角度的圖片用的是外框。
- 測試：`image-ocr.mjs`（本機伺服器提供一張寫著 HELLO 2026 的圖，從網址插入、選取、〔辨識文字〕）。

### 3.9.23 物件移動時畫面不閃（v4.7.0）
- 一個物件拖曳（`dragAnnot`）本來就有：拖曳時一張畫面截圖（`.aghost`，`snapshot`／`snapshotTurned`）跟著走、舊位置蓋一層 `.aveil`，放開後 `holdSelection` 把兩者標成 `.hold` 留著，等 `renderPage` 換上新畫面時才拿掉。
- 多選拖曳（`dragMulti`）以前只移動外框，放開後物件先跳回原位、重畫後才出現在新位置。現在一開始拖就替每個物件做截圖和遮罩，放開時把截圖放進新位置的 `.asel.hold`、遮罩標成 `.hold`；`moveObjects` 失敗時 `clearHolds`。
- 方向鍵微調（`nudgeSelected`）以前也只移動外框；現在第一次按鍵就做截圖和遮罩，寫入時由 `holdSelection` 接手。
- 測試：`move-flicker.mjs` 在放開滑鼠／按完方向鍵之後連續擷取視窗畫面（`capturePage`），每一張都要看到物件在新位置、舊位置沒有它。
- （v4.7.1）舊位置不再蓋半透明白色遮罩：`prepUnder(i, ids)` 用 pdf.js 把這一頁重畫一次、把要移動的物件留空（`annotationStorage` 放 `{deleted:true, id, pageIndex}`、用 `AnnotationMode.ENABLE_STORAGE` 畫，畫完馬上拿掉，原本頁面的畫法不受影響），解析度和頁面畫布一樣。`layerParts` 從它切出舊位置的「底下」（放進 `.aveil.clean`），跟著滑鼠走的圖則是頁面像素中和「底下」不同的部分（只有物件本身，透明背景）。滑鼠停在物件上 120 ms 就先畫（`ensureOverlay` 的 pointerenter），快取 4 份（`UNDER`）；還沒畫好時先用舊的截圖＋白色遮罩，畫好再換上。轉過角度的物件仍用舊做法。
- 測試：`move-flicker.mjs` 把藍色方塊放在頁面的橘色圖上拖曳，舊位置的顏色要和旁邊一樣、跟著走的是藍色。

### 3.9.24 右鍵編輯選單（v4.7.0）
- 選取工具在物件上按右鍵：選取它（`selectAnnot`）並開 `showObjMenu`；在已選取群組的其中一個上按右鍵：群組選單 `showMultiMenu`（對齊、平均分配、複製、剪下、刪除，群組保留）。便利貼照舊是 `showNoteMenu`。編輯文字中按右鍵是 `showTextMenu`。
- 版面由 `formatMenu(e, head, rows, {keepSel})` 畫在 `#ctx`（加 `.fmx`）：一列一種設定——`font`（字型…，開 `openFontMenu(null, at)`）、`size`（可輸入的字級框＋▾＋常用字級，Enter 套用、Esc 取消）、`col`（色票＋〔色環…〕開 `openColorPicker({at})`；目前的顏色不在色票裡就多一個）、`tog`（B／I／U）、`chips`、`num`（粗細，可輸入）、`chk`（框線）、`z`（上下層級四鈕）、`it`（一般項目）。點一下立即套用並關閉選單。
- 文字方塊的列由 `textFormatRows(st, apply, toggle, openFont, editing)` 產生：編輯中 `apply = applyTextFormat`（套用到反白的文字，`keepSel` 讓選單裡點按不搶走反白；字級框例外，靠 `saveTBRange`／`restoreTBRange`），選取整個方塊時 `restyleSelected`。圖形類依 `DRAW_TOOLS[kind].kind` 列出顏色、填色、粗細、實線／虛線、箭頭（讀物件列的 `select[data-s="head"]`）、透明度；戳記：更換、顏色；圖片：更換、辨識整張、框選辨識。目前樣式在 `OBJBAR.style`（`paintObjBar` 存的 `readObjStyle`）。
- `OBJBAR_FOR`：`paintObjBar` 完成（有物件列或確定沒有）時記下物件 id，右鍵選單等它，不用固定等一秒。
- 選單太高時限制在視窗內並可捲動（`.ctx.fmx` 的 `max-height`），位置不會超出畫面上緣。
- 測試：`object-menu.mjs`（矩形：粗細輸入、色票、色環；文字方塊：字級輸入、編輯文字；編輯中：字級 20.5、粗體、色環；群組：靠上；刪除；螢光筆；圖片）。`right-click.mjs`、`textbox-font.mjs` 改成新的行為（右鍵物件會出選單、字型是一列）。

### 3.9.25 插入的圖片：框選範圍辨識（v4.7.0）
- 圖片的物件列：〔辨識整張〕（`readPictureText`）和〔框選辨識〕（`pictureOcrBox`）。框選辨識切到文字辨識工具，記下 `PIC_OCR = {i, box}`，圖片外圍畫虛線框（`.picocr`）；`startOcrDraw` 放開時若在同一頁，只取框和圖片重疊的部分，用 `readRegion(…, {image:true})` 讀。換工具（`setTool`）或 Esc 結束（`clearPicOcr`）。
- 測試：`image-ocr.mjs` 框住 HELLO 2026 圖片的左半，只讀出 HELLO。

### 3.9.26 物件群組（v4.8.0）
- 同一群組的物件在字典裡有相同的 `PDFE_Grp`（字串，`newGroupId()`）。pdf.js 讀不到自訂鍵，所以 `loadGroups(i)` 用 `geoDoc()`（pdf-lib）讀，結果放在 `GROUPS`（鍵是 `版本:頁`）；`grpOf(i, id)` 是同步查詢。文件開啟時 `S.hasGroups = null`，第一次 `loadGroups` 掃全部頁面，沒有群組就設成 `false`，之後不再讀（組成群組或貼上時改回）。`ensureOverlay` 會先讀好這一頁的群組。
- 點群組裡的物件：`setMulti` 整組＋`dragMulti`；整組已選取時再點其中一個（沒拖曳）：只選它（`dragMulti` 的 `onClick`，`selectedGroup()` 判斷選取是不是剛好一整組）。Shift＋點、框選（`withGroups`）都以整組為單位。右鍵：群組選單（`showMultiMenu` 多〔組成群組〕／〔取消群組〕）。
- `groupSelected()`（Ctrl+G、群組列〔組成群組〕）、`ungroupSelected()`（Ctrl+Shift+G、〔取消群組〕；只選一個成員時拆掉它所在的整組），各是一個復原步驟。複製貼上時 `pasteObjects` 把群組 id 換成新的（同一次貼上的同一組換成同一個新 id）。
- 審查後：`pageFilter`、`hasGroups` 列在 `DOC_KEYS`（每個分頁各自）；`loadDoc` 只在開新檔（不是修改、復原、重做）時重設，修改後目前頁被隱藏就移到顯示的頁。`ensureOverlay` 等這一頁的群組讀完才放點擊區。只剩一個（或只有一個看得到）的群組成員當一般物件；只貼上群組中的一個時不帶群組 id。便利貼不加入群組；已經是一整組時 Ctrl+G 不再動作。`GROUPS` 超過 60 筆時只清掉舊版本的。
- 測試：`object-group.mjs`。

### 3.9.27 只顯示單數頁／雙數頁（v4.8.0）
- 檢視列〔頁面：全部／單數頁／雙數頁〕（`#pageFilter`）→ `setPageFilter(f)`，存在 `S.pageFilter`（每個分頁各自，開檔時是 `all`）。`shownPages()` 是要排版的頁；`rowsFor()` 只用這些頁排（對開時 2、4 並排；封面單獨只在第 1 頁有顯示時才適用），`fitScale` 也以它為準。沒排版的頁的元素從畫面拿掉（`layout` 原本就這樣處理不在 `pos` 裡的頁）。
- 上一頁／下一頁（`goPage`）、第一頁／最後一頁只在顯示的頁之間移動；`scrollToPage` 遇到沒顯示的頁（搜尋結果、縮圖、輸入頁碼）會改回顯示全部並提示。縮圖裡沒顯示的頁變淡（`.thumb.pf-off`）。只改檢視，不改文件；列印、轉存仍是全部頁面。
- 測試：`page-filter.mjs`。

### 3.9.28 留下的小問題（v4.8.1）
- `flushNudge`：有開著的便利貼時先寫入便利貼再寫微調（原本微調的修改裡關便利貼，便利貼的修改又等微調，會互等卡住）。`copySelected` 加 `COPYING` 防止同時進行兩次。
- 只有一頁時〔雙數頁〕停用；字級清單〔▾〕再按一次關閉（`ctx.dataset.for = 'sz'`）；群組成員在隱藏／鎖定圖層時提示一次（`HIDDEN_TOLD`）。
- 轉存圖片設定：`pad`、`macOn`、`lastDir` 只採用合理的值（讀取與匯入設定檔都檢查）。右鍵選單等最新一次 `paintObjBar`（`OBJBAR_GEN`）。字級框取得焦點時反白文字用 `CSS.highlights` 標示。簽章時文字還在修改會提示。
- 測試：`align.mjs`（便利貼＋微調不卡、剪下兩次）、`object-group.mjs`、`page-filter.mjs`、`textbox-size.mjs`、`export-prefs.mjs`；`object-style-2.mjs` 加等待（偶爾失敗的那一項）。

### 3.9.29 留下的小問題第二批（v4.8.2）
- 文字方塊四角縮放（`scaleTextBox`）：倍率先限制在「最小的字到 4、最大的字到 400」之間，各字級比例不變；沒有任何字級改變時不寫入（不多一個復原步驟），仍保持選取。
- 物件貼上：Ctrl+Shift+V 貼在原位置（滑鼠在頁面上也一樣，`pasteObjects({inPlace:true})`）；同頁再貼的位移在貼上成功後才累加（`clip.step`）；`OBJ_CLIP.src` 記分頁 id（`docId`），不留住關掉的分頁；剪下時刪的是剛複製的那份清單；來源仍加密時不複製。頁面右鍵選單的 Ctrl+V 提示只在剪貼簿是頁面時顯示。
- 網址圖片：`data:image/…` 網址在本機解碼（`DATA_IMG`、`dataUrlFile`）；名稱用伺服器給的檔名（Content-Disposition，`urlFileName`），只去掉圖片副檔名（"v1.2" 保留）；BMP 要有正確的標頭大小、含 `<html` 的不算 SVG（`imageKind`）；讀圖片時〔下載〕保持灰色；超過 1.5 億像素不插入；換一張待放的圖片時釋放舊的 blob 網址（`setPendingImg`）。
- 同時複製／剪下兩次：第二次提示稍候。群組成員沒顯示（隱藏、鎖定）時，只剩一個也會提示一次。
- 測試：`textbox-size.mjs`、`object-copy.mjs`（Ctrl+Shift+V、剪下）、`image-url.mjs`（data 網址、名稱、假 BMP）。

### 3.9.30 選取時頁面不跳動（v4.8.3）
- 頁面上方的列（`#hint`：工具設定、選取物件的設定列）出現、改變高度或消失時，`ResizeObserver` 把 `viewer.scrollTop` 加減同樣的高度，頁面在畫面上的位置不變（雙擊群組裡的文字方塊會點在原來瞄準的地方）。捲到最上面時無法往上補，仍會移動。
- （v4.8.4）從網頁拖進視窗的連結：是圖片（副檔名、`data:image`、或拖曳時附帶的 `<img src>` 就是它）且有開著的 PDF 時，開「從網址插入圖片」並自動下載（`imageUrlDialog(u, {auto:true})`），不再當成 PDF 下載。測試：`image-url.mjs` 最後一段。
- 測試：`bar-steady.mjs`；`textbox-size.mjs` 點別的程式做的文字方塊前先捲到看得到的地方。

### 3.9.31 留下的小問題第五批（v4.8.5）
- 「從網址開啟」下載到的是圖片（`main.js` 回 `why:'isimage'`）且有開著的 PDF：改開「從網址插入圖片」並自動下載；沒有開 PDF 時說明要先開 PDF。
- 轉過角度的圖片做文字辨識（`readPictureText`）：`ocrImage(i, box, turn)` 先把外框畫出來，再以中心轉回 `-deg`、切成圖片本身的大小，再辨識。
- 測試：`image-url.mjs`（沒副檔名的圖片連結）、`image-ocr.mjs`（轉 30° 的圖片）、`move-flicker.mjs`（轉過角度的物件拖曳時舊位置看起來和旁邊一樣）。測試掛鉤 `turnSel(deg)`。

### 3.9.32 右鍵選單的貼上、移動時工具列不閃、物件跨頁移動（v4.9.0）
- 編輯文字的右鍵選單：剪下／複製／貼上改由視窗本身做（`DESK.editCmd` → `main.js` 的 `edit:cmd` → `webContents.cut/copy/paste()`），和按鍵一樣；網頁自己的 `execCommand('paste')` 在 Electron 被擋。
- 移動、縮放選取的物件時，`holdSelection` 會先放開選取，寫入後再選回來；以前中間 `paintObjBar` 會把上方的設定列拿掉又放回來（閃一下，頁面也跟著跳）。`BAR_HOLD`：放開到選回來之間設定列保持不動（`selectAnnot`、`deselectAnnot`、`clearHolds` 解除，4 秒保險）。
- 物件跨頁移動：`dragAnnot`（移動）與 `dragMulti` 在指標移到另一頁上方時顯示跟著滑鼠的圖（`floatGhost`，`.xghost`），原本頁上的選取框隱藏；在那一頁放開時 `moveAcrossPages(i, j, moves)`：把註解（和它的 Popup）從第 i 頁的 `/Annots` 拿掉、放到第 j 頁，設 `P`；兩頁轉向不同時用 `turnAnnotDict` 轉；再用 `moveAnnotInDoc` 放到放開的位置（夾在頁面內）。一個復原步驟，之後在新頁選取。
- 審查後：自動捲動時也更新指標下的頁（`dragAssist` 的回呼呼叫 `xover`），放開時再算一次；群組跨頁時用同一個位移並夾在頁內、舊位置的遮罩保留到重畫、失敗時群組仍選取；被分開的群組（沒移動的成員在隱藏或鎖定的圖層）移過去的部分換新的群組 id；便利貼的 Popup 也一起轉；拖曳中按 Esc、視窗失焦或指標取消時拿掉浮動圖、什麼都不動；`edit:cmd` 只接受主畫面。單頁檢視或單／雙數頁過濾時，看不到的頁不能拖過去（限制）。
- 群組移動（`moveObjects`）也用 `BAR_HOLD`，寫入到選回群組之間設定列不動。分頁列（`#tabbar`）也接上 `wheelSideways`：檔案多開時滾輪左右捲動（測試 `tab-wheel.mjs`）。
- 測試：`object-menu.mjs`（選單貼上）、`bar-steady.mjs`（拖曳、群組、方向鍵時設定列逐格不變）、`cross-page-move.mjs`。

### 3.9.33 分頁清單、完整檔名、Shift 等比例縮放（v4.10.0）
- 分頁顯示完整檔名（`.dtab` 不再縮、`.nm` 不截斷），分頁列捲動（滾輪 `wheelSideways`）。兩個以上分頁時，分頁列最右邊有〔N ▾〕（`data-tablist`，sticky）→ `showTabList`：列出所有分頁（完整檔名、未儲存的點），勾選後〔關閉勾選的分頁（N）〕逐一 `closeTab`（有未儲存修改的照舊先問）；〔全選〕〔全不選〕；〔切換〕到那個分頁。
- 調整大小（`dragAnnot` 的把手）：按著 Shift 時任何物件都等比例（角落與邊上的把手；邊上的把手另一邊以中線為準跟著變），文字方塊一律等比例，戳記與圖片的角落不按 Shift 也等比例（以前 Shift 反而取消）。
- 審查後：清單裡勾了方塊後 Esc 也能關（`ctx.onkeydown`）；`closeTab` 回傳是否關了，批次關閉時某個檔案選〔取消〕就停下，正在看的分頁最後關；〔全選〕〔全不選〕不重畫清單；`.tabbar` 的 `scroll-padding-right` 讓目前的分頁不被〔N ▾〕蓋住；忙碌中關分頁會提示。Shift 縮放用同一個倍率算兩邊，不會小於 MIN。
- 測試：`tab-list.mjs`、`resize-shift.mjs`。

### 3.9.34 頁面符合圖片（v4.11.0）
- `fitPageToBox(i, b)`：第 i 頁的 MediaBox 與 CropBox 都設成 b（看到的座標，經 `visToPdf` 換成紙上的座標，所以旋轉、裁切過的頁也對），刪掉 TrimBox／BleedBox／ArtBox；頁面上的內容與物件留在紙上原處，框外的被裁掉。已經一樣大就提示、不動。經 `mutate()`，一步復原。
- 入口：選取插入的圖片 → 工具列〔頁面符合圖片〕（`data-o="fitpage"`）或右鍵選單（`fitPageToPicture`，旋轉的圖片用外框）；擷取圖片工具點到頁面裡的圖片 → 列上的〔頁面符合圖片〕（`data-x="fit"`，用目前的框，可以先拉框調整）。
- 審查後：只取圖片在頁面上的部分（頁面不會變大，原本被裁切的內容不會露出來），小於 3 pt 不做；方向鍵移動還沒寫入時先寫入再量位置（`flushNudge`），換了分頁就不做。
- 測試：`page-fit-image.mjs`。

### 3.9.35 開啟 Word 檔（v4.12.0）
- 〔開啟〕的檔案選擇、拖曳進視窗、從檔案總管「開啟檔案」（`pdfArgs`）都接受 Word 檔（`WORD_EXT`：.docx .docm .doc .dotx .dotm .dot .rtf .odt）。`openPath` 遇到 Word 檔交給 `openWordPath`。
- 轉換在主程式：`word:open`（main.js）→ `wordToPdf`（word.js）：需要 Word 2010 以後（`wordVersion` ≥ 14），沒有就回 `noword`。檔案先複製到暫存資料夾，PowerShell 透過 COM 唯讀開啟（`AutomationSecurity = 3` 巨集一律不執行；給一個假的開啟密碼，有密碼的檔案直接失敗而不是跳出詢問 → `password`），`ExportAsFixedFormat(…, 17)` 存成 PDF，讀回位元組；Word 一定關閉，暫存資料夾刪掉。取消與 10 分鐘上限沿用 `word:cancel`／`stopWord`。不動登錄檔設定。
- 畫面：轉換時有「開啟 Word 檔」視窗（〔取消〕）；成功後開新分頁，名稱是 `X.pdf`，`S.handle = {kind:'file', name, path:Word 檔路徑, word:true}`（沒有 getFile／createWritable）：另存新檔建議 Word 檔的資料夾、`avoid` 擋住原檔、同一個 Word 檔再開一次只切換分頁。
- 審查後：
  - 送進視窗的檔案排隊依序開啟（`queueOpenPath`），主程式的 Word 工作一次一個（`oneAtATime`：轉存 Word 也是，停掉的工作用 `stopWord` 關掉「之後開的所有 Word」，所以不能同時有別的）。
  - 已經有視窗開著（設定、列印、轉存 Word）時，Word 檔等它關掉才開始，不會把它取消。
  - 從網路下載的檔案（`Zone.Identifier` ZoneId ≥ 3，`zoneOf`）先問過才開（不經過 Word 的「保護的檢視」）。
  - `Documents.Open` 加上 `NoEncodingDialog`（第 15 個參數，中間用 `[Type]::Missing`），不會卡在選編碼的視窗；錯誤另外印出最內層的 HResult，`800A1520`（Word 5408：密碼錯誤）不論 Word 是什麼語言都認得。
  - 拖進不在磁碟上的 Word 檔（郵件附件）會提示先存到電腦；從 X.docx 開的分頁轉存 Word 時建議 `X_轉存.docx`；程式啟動時清掉超過一小時的暫存資料夾。
- v4.12.1：使用者電腦上 `Documents.Open` 的 15 個位置參數（中間 `[Type]::Missing`）失敗：「無法將 "bool" 類型的 "True" 值轉換成 "Object" 類型」。兩個腳本（`WORD_PS`、`WORD_PDF_PS`）改用共用的 `psHelpers`：`Open-WordDoc` 先以參數名稱經 IDispatch 呼叫（`InvokeMember('Open', …, $names)`），只有在這種呼叫本身失敗（不是 Word 回報的 800A… 錯誤，`Test-WordError`）時才改用簡短的位置參數；`Close-WordDoc`、`Quit-Word` 同樣有不帶參數的備援；匯出 PDF 時 `ExportAsFixedFormat` 呼叫失敗就改用 `SaveAs2(…, 17)`。
- v4.24.0 起 `wordToPdf` 是 `officeToPdf` 的 Word 版（見 3.9.49）；有密碼的 .docx 也不啟動 Word 就直接說。
- 測試：`open-word.mjs`（主程式的 word:open 換成假的 Word）、`word-main.mjs`（wordToPdf 的流程）。在真的 Windows＋Word 上還沒有實測。

### 3.9.36 大型檔案不卡頓（v4.13.0）
- 頁面在背景畫：`app/render-worker.mjs` 是一個 Web Worker，裡面跑 pdf.js（解析也在同一個執行緒，`pdf-worker.mjs` 被 import 後 pdf.js 用「fake worker」），用 OffscreenCanvas 畫頁面，回傳 ImageBitmap（轉移，不複製）。主畫面（`renderPage`）與縮圖（`buildThumbs`）都經 `rwRender`；回來的圖用 `bitmapCanvas` 畫進一般的 2D canvas，其他程式（`canvas.pc` 取色、快照、文字辨識）照舊可以讀。縮圖等頁面畫完才畫（`rwPagesIdle`）。
- 文件以版本傳給 worker（`S.version` 跨分頁唯一，`rwDoc` 傳一份複本），worker 保留最後三份。worker 裡沒有 DOM：`OffCanvasFactory`、`NoFilterFactory`（轉換函數、高對比的 SVG 濾鏡省略）、`ownerDocument` 只有 fonts 與 canvas、`useWorkerFetch:true`。
- 圖片位置（擷取圖片、`detectImages`）由 worker 從畫頁面用的運算清單算出（`imgboxes.mjs` 的 `imageBoxesOf`，`skipAnnotations` 跳過註解），同一張圖不再為了找位置再解碼一次；還沒畫過的頁用 `rwBoxes`。`imageBoxesOf`、`boxMeet`、`sameBox` 搬到 `app/imgboxes.mjs`，主程式 import。
- JPEG 用瀏覽器內建的解碼器（約快五倍）：pdf.js 在 Chromium 預設不用，因為它會照 Exif 方向轉圖。`app/pdf-worker.mjs` 包住 `ImageDecoder`：先拿掉 Exif（`stripExif`）、`colorSpaceConversion:'none'`，再交給原生解碼器；它是 pdf.js 的 `workerSrc`，`PDF_OPTS.isImageDecoderSupported = true`。
- worker 出錯（`rwFail`）就全部改回在視窗裡畫（原本的做法），單頁畫失敗也會改在視窗裡畫（`RW.stats.fallback`）。移動物件時的「底圖」（`renderUnder`）、編輯後先畫好的新頁（`prerenderNew`）、匯出、列印仍在視窗裡畫。
- 量測（xvfb，審查修正後）：65 MB 單張照片首頁 10.3 秒 → 2.6 秒；30 頁 A0 向量圖首頁 7 秒 → 2.7 秒（每段讓出執行緒以便取消，比不讓出的 1.5 秒慢），捲動時視窗不再被卡住（原本 20 秒裡卡 20 秒）。修改原文、字型辨識要讀字型時才在視窗載入該頁字型（`pageFontsLoaded`）。
- 審查後：
  - 需要 SVG 濾鏡的頁（柔和遮罩 SMask、轉換函數）worker 畫不對：`NoFilterFactory` 被叫到就回 `filters`，那一頁改在視窗畫並記在 `RW.here`（之後直接在視窗畫）。
  - worker 裡 pdf.js 沒有 rAF，一頁畫完前讀不到「取消」：`task.onContinue = next => setTimeout(next, 0)`，每個請求開始前也先讓出一次。
  - 圖片位置真的從畫頁面的運算清單算（`page._intentStates` 裡正在畫的那份；`RenderTask` 的內部欄位是私有的）。
  - 縮圖一個一個畫（`thumbTurn`），每張之前等頁面畫完、檢查版本；註解與連結的點擊區不等圖片位置。
  - 兩分鐘沒回應就不用 worker（`RW_LIMIT`）；worker 裡沒接住的錯誤送 `fatal`。
  - 文件複本用轉移送；編輯前的版本與關掉分頁的版本會 `drop`。`stripExif` 只看「Exif\0」。
- 測試：`smooth-render.mjs`（Exif 方向、原生解碼、背景畫頁面與縮圖、重的頁不卡、圖片位置、編輯後重畫、worker 失敗改回、柔和遮罩、沒內嵌字型的中文、取消）。

### 3.9.37 檔案資訊（v4.14.0）
- 〔開啟 ▾〕→〔檔案資訊〕（`showFileInfo`）：使用者不必把檔案傳出來，就能看出為什麼開得慢。列出開啟每一步的時間（`S.timing`：`OPEN_T` 從讀檔開始，`loadDoc` 記錄讀取 PDF、頁面大小，`pageDrawn` 記錄第一個畫好的頁）、頁面在背景或視窗畫、內建 JPEG 解碼的張數，以及前 60 頁每張圖（`pageImagesInfo`：pdf-lib 讀 XObject，表單裡的也看）的格式、像素、檔案中的大小、那一頁畫了多久（`S.renderMs`）。JPEG 2000、JBIG2／CCITT、超過 5,000 萬像素時附說明。〔複製文字〕把整份報告複製成文字。
- 第一個頁面超過 4 秒（`SLOW_OPEN`）才顯示時提示一次，指向檔案資訊。`timing`、`renderMs` 是每個分頁自己的（`DOC_KEYS`）。
- 審查後：開始時間跟著這次開啟傳下去（`openPath` → `openFile` → `openInNewTab` → `loadDoc` 的 `t0`，等待列印視窗或修改的時間不算），不再用全域變數；還沒畫出頁面就切到別的分頁時記為「沒有記錄」（`stashActive`）；每頁的時間是 worker 回報的這一頁本身畫的時間（`ms`），另記背景讀取 PDF 的時間（`docMs`）；只記第一次畫的時間，編輯後依 `matchPages` 對到新頁碼；讀不到圖片資訊時仍顯示時間；整理時顯示忙碌、換了分頁或有別的視窗就不開；最多列 200 張。
- 測試：`file-info.mjs`。

### 3.9.38 大檔讀取更快、記憶體更省（v4.14.1）
- 使用者的檔案（檔案資訊回報）：430 MB、1 頁、疊了 9 張以上 4961 × 3508 的 Flate 圖片；從磁碟讀取 18.2 秒、這頁畫了 29.9 秒。
- 讀檔不再經 ipc 訊息複製（600 MB 要 10 秒）：`file:url` 給一個一次性的 `app://bundle/__file/<token>/…`，`protocol.handle('app')` 用 `net.fetch(file://)` 串流，視窗 `fetch` 讀進來（`readLocal`；失敗才用 `file:read`，錯誤訊息照舊）。`openPath` 與 Claude 的開檔直接把位元組交給 `openFile({name, bytes})`，不再包成 File 再讀出（兩次複製）。
- 視窗的 pdf.js 不再拿整份複本：`rangeSource` 用 `PDFDataRangeTransport` 只給它要的段落（`disableAutoFetch`）；頁面與圖片在 render worker 畫，視窗只讀文字、註解、頁面大小、字型。
- 量測（600 MB 類似檔案）：從磁碟讀取 5.8 → 2.5 秒、解析 0.57 → 0.1 秒；畫這頁約 8 秒（13 張大圖的解碼，檔案本身的成本）。

### 3.9.39 多核心解圖、記住畫好的畫面（v4.15.0）
- 使用者的海報（v4.14.1 後）：讀檔 1.8 秒，這頁畫了 26.2 秒（9 張 4961 × 3508 Flate 圖）。使用者選了「多核心解圖」與「記住畫好的畫面」；兩者都只影響螢幕，列印與存檔用檔案本身。
- render worker 改成可以有好幾個（`RW.ws`，`rwWorker(k)`；`RW.w` 是第 0 個：頁面、縮圖、圖片位置）。worker 的文件都用 `PDFDataRangeTransport` 向視窗要段落（`range` → `rwServe` → `range-data`），不再傳整份複本；`RW.src` 記每個文件鍵的位元組（`base`，加上 `tail`）。
- 多核心解圖（`splitRender`、`makeSplit`）：檔案 ≥ `SPLIT_MIN`（24 MB）時，頁面圖片總量 ≥ 24 MB 且有兩張以上，就在頁面繪圖指令的最外層（`q…Q`、`BT…ET`、`BMC/BDC…EMC`、單一指令）切成 `RW_MAX`（核心數 − 1，2～4）段，每段圖片量差不多；之前在最外層設定的狀態（cm、gs、顏色…）在每段開頭再設一次。每段是「原檔＋一段增量更新」（`incrementalTail`：新的內容串流、指向它的頁面、自己的 xref 與 trailer，/Prev 指回原本的；新物件號碼取 `/Size` 之後，pdf-lib 不算物件串流本身），各由一個 worker 畫在透明底上（`clear`），依序疊在白底上；只有最後一段畫註解。混合模式、柔和遮罩、最外層的裁切、沒關好的區塊、加密檔：不切。任一段失敗就整頁一次畫。圖片位置由各段合併。
- 縮圖：頁面已經畫好就直接縮小（`thumbCopy`），不再畫一次。
- 記住畫好的畫面（`keepPage`、`showKeptPages`；main.js `pagecache:get/put`）：從磁碟開啟、沒編輯過（`S.timing.ver`）的檔案，畫了 1.5 秒以上的頁面存成 JPEG（最長邊 2400 px）在 `userData/page-cache`，鍵是路徑＋大小＋修改時間＋頁碼（大小要等於視窗裡的位元組數）；再開時先把可見頁面的圖放上去，畫好再換掉。最多 300 MB，最久沒用的先刪。Word 轉來的不存。
- 量測（600 MB、13 張圖、4 核心）：第一個頁面 11.8 → 5.4 秒（這頁 8.2 → 3.7 秒）；再開時 1.7 秒就看到記住的畫面。
- 審查後：
  - 分段的文件鍵含頁碼（`${ver}#${i}.${g}`），同一份檔案第二頁要切時不會拿到第一頁的分段。
  - 不切的情況多了：頁面表單、圖樣、註解外觀裡有混合模式／柔和遮罩／轉換函數（`blendsIn` 遞迴）；有螢光筆註解；檔頭不在 0。
  - 最外層狀態：在所有 q…Q 之外設定的（也包括 BT…ET、BDC…EMC 裡面）都在後面的段落重設；在那裡的裁切（W、W*、Tr ≥ 4）就不切。
  - 只看「每頁平均 ≥ 24 MB」的檔案（不為大型多頁檔解析 pdf-lib）。
  - 需要視窗畫的頁直接在視窗畫（`RW.here`），不再多試兩次。分段的 worker 出錯只停用多核心（`splitFail`、`RW.noSplit`）。
  - 縮圖只在頁面畫得比縮圖大時才拿來縮，平滑縮小。
  - 記住畫好的畫面：設定 → 外觀可以關掉（`pdfeditor.pagecache.v1`，關掉時一併清除）、〔清除記住的畫面〕（`pagecache:clear`）；30 天沒用自動刪除；先寫暫存檔再改名；放上的預覽圖標 `data-kept`，取色、快照、底圖都不讀它，頁面畫不出來時拿掉。
- 測試：`parallel-render.mjs`（切開畫與一次畫逐像素比對、混合模式不切、編輯後再切、縮圖直接縮小、圖片位置）、`page-cache.mjs`。

### 3.9.40 使用者要的七項功能（v4.16.0）
- **最近開啟的檔案**（`recentFiles`、`addRecent`、`showRecent`、`paintRecentWelcome`）：從磁碟開啟的 PDF 與 Word（`openFile` 有 `handle.path` 時記下），最多 15 筆，在〔開啟 ▾〕→〔最近開啟〕與歡迎畫面；點了先 `file:exists`，不在就提示並移除。存 `pdfeditor.recent.v1`，在 `SETTINGS_SKIP`（不匯出）。歡迎畫面上面另有我的最愛與常用文件（3.9.54）。
- **自動備份未存檔的修改**（`backupDoc`、`backupTick`、`offerRecovery`；main.js `recovery:*`）：每 15 秒看一次，有未存修改且備份比修改舊的文件（一般 20 秒、50 MB 以上 2 分鐘一次）用 POST 串流寫到 `userData/recovery/<執行代號>-<文件 id>.pdf/.json`（`app://bundle/__backup/<token>`）。另存、關分頁、正常結束（main `will-quit` 刪這次執行的）就刪；畫面當掉（`render-process-gone`）會保留。下次啟動列出之前留下的，〔恢復〕開成未存檔的分頁（handle 指向原檔，另存時建議同一資料夾、不能覆蓋原檔），〔全部捨棄〕刪掉。注意：這不是「自動存檔」——原檔一律不寫。main 為每個 id 記丟棄次數（`rcGen`）：丟棄前要的寫入，寫到一半或寫完都會再刪（回 409）；暫存檔名含 token；`recovery:list` 順便清掉之前執行留下的 `.tmp` 和缺 `.json`／`.pdf` 的另一半；`recovery:begin` 重設 `recoveryKeep`（當掉後重新載入是新的執行）。恢復時先替新分頁備份再刪舊備份。
- **頁碼、頁首頁尾、浮水印**（`showPageMarks`、`applyPageMarks`，〔加頁 ▾〕）：每頁加獨立的內容串流（標 `PDFE_HF`），頁面原本的內容包在 q…Q 裡；再套用先拿掉舊的（`hfStrip`），〔移除全部〕全部拿掉。內容裡也有標記：記號是 `/PDFE_HF BMC … EMC`，包住原內容的是 `/PDFE_HFq MP q` … `Q /PDFE_HFQ MP`，所以其他編輯把串流合成一個之後（`appendPageContent`、隱藏文字等）`hfCut` 照樣切得掉。字型、透明度用固定名字 `PDFE_HFF`／`PDFE_HFG` 直接放進頁面的 Resources（`hfRes`；不用 pdf-lib 的 `newFontDictionary`：它每次都會再包一層 q…Q，名字還會加亂碼），拿掉時一起刪。位置依看到的頁面（旋轉頁也正），思源黑體只嵌入用到的字；{頁碼} {總頁數} {日期} {檔名}；範圍：全部／指定／單數／雙數、第一頁不加。浮水印可設字級、顏色、透明度（ExtGState ca）、角度、放在內容下方。設定記在 `pdfeditor.pagemarks.v1`。
- **分割與合併**（`showSplit`、`showMerge`，〔加頁 ▾〕）：分割每 N 頁／每頁／範圍（`splitRanges`：「1-3, 4-6, 7-」），檔名「原名_第1-3頁.pdf」，用 `export:plan`（rename）不覆蓋任何檔；資料夾預設原檔所在處。合併：開著的分頁與〔加入檔案…〕（Word 檔要先開成分頁；有密碼的、不是 PDF 的拒絕；仍加密的——簽署過的「限制編輯」檔——分割、合併、壓縮都拒絕），↑↓ 調順序，結果開成新分頁「合併.pdf」（未存）。
- **壓縮另存**（`showCompress`，〔輸出 ▾〕）：另存新檔，目前的文件與原檔不變。保留文字：依圖片被畫出的最大尺寸算需要的像素（螢幕 100／一般列印 150／高品質 300 dpi），8 位元灰階或 RGB 的 JPEG／Flate（含 PNG 預測）縮小成 JPEG（`imageBitmapOf`、`compressKeep`，SMask、Mask 保留，3 色的 ICCBased 色彩空間保留；SMask 有 Matte 的、DecodeParms 和寬度／顏色數對不上的、解出來長度不夠的都不動；DecodeParms 是陣列也讀），變小不到 10% 就不換；整份沒有變小就不另存；每頁轉成一張圖（`compressFlat`，用 render worker 畫）。`stripExif` 搬到 `app/jpeg.mjs` 兩邊共用（視窗不能 import pdf-worker.mjs：那會讓 pdf.js 改成同執行緒）。
- **海報列印 印成 A3～A0**（`POSTER_SIZES`、`posterPct`）：選了就算出第一頁要放大的 %（A4 → A1 = 283 %）。分割列印本身是原有的「海報」版面。
- **塗黑**（工具在〔標示 ▾〕，`addRedactMark`、`applyRedact`）：先標記（Square 標 `PDFE_Redact`，內文「塗黑範圍…」，清單上叫「塗黑範圍」），〔套用塗黑（N 處）〕後，有標記的頁整頁畫成一張圖（最多 300 dpi、4000 萬像素），框塗黑，頁面只剩那張圖（Annots、Thumb、PieceInfo、各種 Box、Group、StructParents、Metadata、UserUnit 都刪，MediaBox＝CropBox，Rotate 0）。頁上的表單欄位拿掉（`dropWidget`：欄位沒有別頁的 widget 就整個從 AcroForm 移除，連值一起），文件的 StructTreeRoot、MarkInfo 刪掉（ActualText、Alt 會留著頁面的字），別頁註解指向被刪註解的 IRT／Popup／Parent 拿掉，最後把文件裡已經沒人指到的物件全部刪掉（不然 pdf-lib 照樣會寫出舊的頁面內容）。書籤、文件資訊不動（對話框有說）。有標記還沒套用就另存或列印，會先問（`redactPending`：返回／仍要…／先套用塗黑）。其他頁不動，一步復原。
- 測試：`recent-files.mjs`、`recovery.mjs`、`page-marks.mjs`、`split-merge.mjs`、`compress.mjs`、`poster-size.mjs`、`redact.mjs`。

### 3.9.41 填寫表單、比對兩個版本（v4.17.0）
- **填寫表單**（〔簽名 ▾〕→〔填寫表單〕，或用選取工具點頁面上的欄位；`formWidgets`、`fieldClicked`、`formFields`、`showFillForm`、`fillFields`）：
  - 欄位在頁面上有 `.fldhit` 點擊區（`ensureOverlay` 加，選取工具才看得到）。核取方塊／單選按鈕點一下直接改（`FF_BUSY` 防連點），其他欄位開視窗並跳到那一欄。
  - 視窗的欄位用 pdf-lib 從目前的 bytes 讀（另外 load 一份，不動 S 的）：文字（多行、密碼、MaxLen）、核取方塊、同名但 on-state 不同的核取方塊（Yes／No）和單選按鈕都當成「選一個狀態」（有 /Opt 就用 /Opt 顯示）、下拉與清單（存的值 vs 顯示的字分開，可編輯下拉的自訂值也列出，多選清單）。隱藏欄位不列；按鈕、簽章欄位、rich text 不列。名稱用 /TU，沒有就用最後一段，重複時用全名。
  - 只寫使用者改過的欄位（文字比較時 \r\n 正規化）：按鈕直接寫 /V 和每個 widget 的 /AS（pdf-lib 的 check() 只認第一個 on-state）；下拉／清單直接寫 /V（存的值）和清單的 /I（pdf-lib 的 select() 要顯示的字，存的值不同時會丟錯或把下拉變成可編輯）。
  - 外觀只重畫改過的文字／選單欄位：字有非拉丁就嵌思源黑體子集，否則 Helvetica；選單暫時把 /V 換成顯示的字再畫，畫完 /V、/I、/DA 都還原。最後 `doc.formCache.value = undefined`，讓 `doc.save()` 不再用 Helvetica 重畫所有沒外觀的欄位（中文表單會丟 WinAnsi 錯）。一個都寫不進去就不算修改（不留復原步驟）。
- **比對兩個版本**（〔開啟 ▾〕→〔比對版本〕；`showCompare`、`showCompareResult`、`cmpDiff`、`pixelDiff`）：目前的文件和另一個開著的分頁或磁碟上的 PDF 逐頁比（第 k 頁對第 k 頁）。文字：pdf.js 的文字切成字（中文一字一個），去掉頭尾相同的部分後做 LCS（超過 400 萬格就整段當不同）；畫面：兩頁用同一比例畫小（寬 600 px 以內），6 px 方格比色差，相鄰的方格合成一個框。結果視窗左邊頁面清單，右邊兩張圖加紅框、文字差異（只在另一版：紅色刪除線；只在目前的文件：綠色底線）。另一份用自己的 PDFWorker 開，視窗關掉就 destroy。
- 測試：`forms.mjs`、`forms-tricky.mjs`、`compare.mjs`。

### 3.9.42 書籤、裁切頁面、圖片轉 PDF、加密另存與有密碼的 PDF（v4.18.0）
- **書籤**（側邊〔書籤〕分頁，`#p-marks`；`bmRead`、`bmWrite`、`bmTarget`、`bmNamed`、`bmEdit`、`bmAction`、`bmStartAdd`、`bmRename`、`buildMarksPanel`）：/Outlines 讀成樹（迴圈或共用節點在回來處切斷，超過 2 萬個標成 truncated、不能改）。點了跳到它的頁（頁參照或頁碼、/Dests 或 /Names 的具名目的地、GoTo 動作），連續檢視時捲到 /XYZ、/FitH 指的高度。每個修改一步復原：整棵重寫（每個書籤新的字典，保留舊的 /Dest、/A、/C、/F、/SE 等，重新連結並算 /Count；舊的留給 pruneUnused）。選取（`bmSel`）每個分頁各自記；收合狀態（`bmFold`，以路徑記）在 `bmEdit` 裡跟著節點搬。做不到的（最上面再往上、最外層再往外）先用 geoDoc 判斷，不進 mutate。〔＋ 新增〕先出輸入框，Enter 才寫入，沒打字就點別處不新增。
- **裁切頁面**（工具 `cropPage`，〔加頁 ▾〕；`showCropPage`）：拖曳的框換成「看到的頁面四邊各裁多少」，套用到這頁／全部／單數／雙數／指定頁（`hfPages`），每頁用自己的 `vp1` 換回 PDF 座標，夾在 MediaBox 內寫成 /CropBox（已裁過的頁在看得到的範圍內再裁）。放不下的頁跳過（全部放不下就不算修改）。〔還原整頁〕刪掉頁面自己的 /CropBox；頁面樹上有繼承的 /CropBox 時改成在頁面上寫 MediaBox。
- **用圖片建立 PDF**（〔開啟 ▾〕→〔圖片轉PDF〕，`#fImgPdf`、`showImagesToPdf`）：A4／Letter 依圖片直放橫放、圖片等比縮放置中，或原圖大小（96 dpi）；邊界 0／10 mm；開成未存的新分頁「圖片.pdf」。`loadImageFile` 改了：JPEG 有 EXIF 轉向（`jpegOrientation`）時用 img 元素畫正再存 JPEG（插入圖片也一起修好）。
- **加密另存**（〔輸出 ▾〕，`showProtect`；`pdfcrypt.js` `encryptPdf`、IPC `pdf:encrypt`）：AES-256（V5 R6），檔案金鑰隨機，U/UE/O/OE/Perms 照 ISO 32000-2；每個字串和串流用檔案金鑰 AES-CBC（隨機 IV），簽章字典的 /Contents 不加密，存成沒有物件串流的檔案。密碼照輸入的 UTF-8（pdf.js、qpdf 也是這樣用）。沒給權限密碼時用隨機的。仍加密的檔、有讀不懂物件的檔拒絕；有數位簽章先問；之前先寫入未完成的編輯、問尚未套用的塗黑。
- **有密碼的 PDF**：`decryptPdf(bytes, password)`／`fileKey(enc, id0, password)` 接受開啟密碼或權限密碼（R2–R6；AES-256 時照原樣和 NFKC 兩種都試，回傳成功的那個給 pdf.js 比對用）。`readablePdf(bytes, name, {ask})` 需要密碼時用 `askPassword`（自己的 `#pwAsk` 視窗，蓋在其他視窗上，不會把合併／比對視窗換掉）；取消時 `openInNewTab` 丟 `PasswordCancelled`。Claude 的 `pdf_open` 用 `ask:false`，回報需要密碼；PDF 包裡的檔案也不問。用密碼開啟的檔案顯示解密後的內容；v4.31.0 起存檔時可以保留原本的開啟密碼（3.9.61）。
- 測試：`bookmarks.mjs`、`crop-pages.mjs`、`images-to-pdf.mjs`、`pdf-protect.mjs`（含 pikepdf 交叉驗證），`encrypted-open.mjs`、`insert-pdf.mjs` 改成問密碼的新行為。

### 3.9.43 量測、批次處理（v4.19.0）
- **量測**（`DRAW_TOOLS` 的 `measureDist`／`measureArea`，在〔箭頭 ▾〕；`measurePrefs`、`measureBarHTML`、`measureOf`、`measureText`、`measureNum`、`geomMeasure`、`createMeasure`）：比例 1:N 和單位（mm/cm/m）在工具列（輸入時就記住，`pdfeditor.measure.v1`）。距離點兩下就完成（第二下在同一點不算），面積照多邊形。結果是 PolyLine／Polygon，`/IT /PolyLineDimension`／`/PolygonDimension`，Contents 是數值，`PDFE_Measure` 存 {kind, scale, unit}（讀回時驗證）。外觀：線（距離兩端有短橫線）＋白底＋數值（Helvetica，WinAnsi，² 用 \262，不嵌入；寬度用 canvas 量）。數值放在中間那段的外側（畫面上偏上）或面積的形心（形心跑出頂點範圍時用頂點平均），夾在頁面內。移動、縮放、改樣式（`regenAP`）、旋轉（`commitGeom`）、填色工具（`recolorShape`）都重畫並重算數值。小於 1 的數值用三位有效數字。
- **批次處理**（〔輸出 ▾〕，`showBatch`、`batchOne`、`pagesSeen`、`hfSummary`、`hfAny`、`BATCH_JOBS`）：檔案清單（Word 檔、重複的略過並說明）、工作（頁碼浮水印：用 `hfLast()` 的設定，〔修改設定…〕開 `showPageMarks({settingsOnly:true})` 後回到批次視窗；壓縮：`compressKeep` 保留文字；加密：`pruneUnused` 後 `DESK.encryptPdf`）、存到哪裡（預設第一個檔案的資料夾）。每個檔案用 `readLocal`（不是 quiet，資料夾才會被允許寫入）、`readablePdf`（第一次取消密碼後其他需要密碼的不再問）、有數位簽章的略過；頁面大小用 pdf.js 另開 worker 量（`pagesSeen`，和 `S.pages` 一樣的 `getViewport({scale:1})`）。壓縮後沒變小的不存。檔名「原名＋_頁碼／_壓縮／_加密」用 `export:plan` rename。進度視窗有〔停止〕；結束列出每個「原檔 → 新檔」和沒處理的原因（非中文的錯誤訊息換成一般說明）。
  - 為此 `applyPageMarks` 拆出 `hfMarkDoc(doc, o, seen, name)`，`hfFill(t, i, o, n, name)`、`imageDrawsIn(doc, i, seen, shown)`、`compressKeep(src, preset, step, shown)` 都可以給別份文件的頁面（預設仍是目前的分頁）。
- 測試：`measure.mjs`、`batch.mjs`。

### 3.9.44 多視窗、直接輸入頁碼（v4.20.0）
- **多視窗**（main.js：`wins`、`wstate`（每個 webContents id：ready、loading、gone、run、adopt、primary、dirty、settle）、`targetWin`、`usable`、`winOf(e)`、`createWindow({bounds, adopt})`；IPC `win:open`、`win:take`、`win:adopted`、`win:info`、`win:dirty`、`win:others-dirty`）：
  - 對話框掛在發出要求的視窗（`winOf(e)`）；`send` 送給所有視窗（更新）；Claude 的呼叫和從檔案總管開的檔案送到最後使用、而且可以回應的視窗；Claude 的呼叫記著送去的視窗，那個視窗重新載入、當掉或關閉就回覆失敗。
  - 自動備份每個視窗一個 run（`recovery:begin` 記在 `wstate`）；`recovery:list` 排除所有還開著的視窗的 run；視窗正常關閉刪掉它的備份（`rcDropRun`，並記成 `deadRuns`，寫到一半的備份不留）；當掉的留著（`rcKeep`）。只有第一個視窗（`primary`）啟動時問要不要恢復。`BK_RUN` 加亂數尾巴。
  - `win:open`：`at`（放開的位置，大小同原視窗）、`tile`（原視窗左半、新視窗右半；一半不到 600 寬就不並排；全螢幕先離開）、都沒有時偏移 32 px。帶 `adopt` 時等新視窗回報 `win:adopted` 才回 `{ok}`；新視窗關閉、當掉、載入失敗或回報失敗都是 `ok:false`，原分頁留著。`minWidth` 改成 600。
  - 畫面：分頁拖曳（`tabDragStart`：在分頁列左右拖＝調整順序（`moveTabTo`）；往下拖出分頁列或往上拖出視窗＝移到新視窗；只有一個分頁時不能拖出去；Esc 取消；監聽掛在 window，分頁列重畫時用 `lostpointercapture` 收尾）、分頁右鍵選單（`showTabMenu`）、`moveTabToWindow`（交出 bytes、name、handle、dirty、signed、sigChecked、目前頁、復原／重做（最新的優先，總共約 400 MB 內））、`adoptDoc`（開好、先備份，再回報）、`closeTab(i, {moved})`、〔開啟 ▾〕→〔新視窗〕、`document.title` 顯示檔名。
  - 設定同步：`storage` 事件時重新載入記在記憶體的設定（STYLES、PEOPLE、BINDS、CPS、LAST_TOOL、LAST_ACT、TB_STYLE、RIBBON、VIEW、THEME、PAGECOLOR），不然最後存的視窗會蓋掉別的視窗的設定。
  - 安裝更新：`updateUI` 把本視窗是否有未存修改告訴 main（`win:dirty`），`installUpdate` 先問其他視窗的。
- **直接輸入頁碼**（`pagePicker` 的 `#ppRange`）：輸入時就套用（看得懂才換，「1-」這種還在打的不算），點進去先全選原本的字。
- 測試：`windows.mjs`、`page-range-select.mjs`。

### 3.9.45 擷取圖片像截圖（v4.20.1）
- 使用者要的是「拖曳框出範圍＝擷取那一塊」，整頁用另存新檔。`pageSized(i, b)`：圖片面積 ≥ 頁面的 80%（掃描頁）。這種圖在擷取圖片工具裡：
  - 沒有紅框（`ensureOverlay` 跳過，`data-k` 仍是 `imgResolved` 裡的索引）；
  - 不算在 `imageEdges` 的吸附邊裡（頁面邊緣照舊會吸附）；
  - 點一下不選取；按兩下（`XCLICK`：500 ms 內、8 px 內的兩次點擊）選最上面那張，保留刪除／更換圖片。
- 小圖片照舊：紅框、點一下選整張、從它上面拖曳是自由框選。
- 測試：`extract-screenshot.mjs`；`image-edit.mjs` 的 `pick` 對整頁圖改按兩下。

### 3.9.46 直接儲存（v4.21.0）
- 使用者要求：「預設是另存新檔但還是可以選擇直接儲存檔案」。預設不變（`saveAsNew`），直接儲存只能是使用者自己選的。
- **設定**：`SAVE` = `{mode:'saveAs'|'over', ask}`，存在 `pdfeditor.save.v1`（〔設定〕→〔存檔〕；`storage` 事件同步其他視窗；設定檔匯入時 `SETTING_SHAPE` 檢查）。
- **按鈕**：`savem` 分割按鈕（另存新檔／儲存），主按鈕跟著 `SAVE.mode`（`lastActOf` 特別處理，`FIXED_MENUS` 不記最近用的）。
- **動作**：
  - `actions.save`（Ctrl+S、主按鈕）：依設定走 `saveOver` 或 `saveAsNew`；`readyToSave` 先收尾正在打的字／筆畫／塗黑。
  - `saveOverBlock()`：沒有 `S.handle.path`、`handle.word`（路徑是 Word 檔）、不是 .pdf、瀏覽器版 → 改另存新檔。
- **`saveOver()`**：`SAVE.ask` 或 `handle.locked`（用密碼開的）時先問（〔取消〕〔改用另存新檔〕〔儲存〕＋「以後不要再問」）。
- **`writeOver()`**：
  - 先 `pruneUnused`，簽章文件除外。
  - 呼叫 `DESK.saveOver(path, bytes, {expect:handle.stamp, force})`。
  - 回 `changed` 時問〔仍要覆蓋〕。
  - 成功後更新 `stamp`；存檔期間又改了就保持未存。
- **`stamp`**：`stampHandle`，在開檔（`openInNewTab`）和另存後讀 `file:stat` 的時間與大小。`stamp`、`locked`、`word` 跟著移到新視窗帶過去。
- **main.js**：
  - `file:save-over`：只收 .pdf、要已存在的檔案；先複製到 `userData/originals/<毫秒>-<檔名>`（`pruneOriginals`：30 天、最多 200 個，依檔名的時間）；暫存檔加 rename；被鎖住時回「正被其他程式開著」。
  - `file:stat`、`originals:open`。
- **關閉分頁**：可以存回原檔時多一個〔儲存〕。
- **審查後補強**：
  - `saveOverRun` 一開始就固定文件、handle 和 bytes；每個詢問視窗關掉後 `stillHere` 確認還是同一個分頁，不是就不存（避免問的時候從檔案總管開了別的檔案，把別的內容寫進去）。
  - `SAVING_OVER`：一次只存一個。
  - `stamp` 在 `openPath` 讀檔前先取；`openInNewTab` 只補沒有 stamp、也不是恢復的。沒有 stamp 時 main 回 `{changed:true, unknown:true}`，問「無法確認」。
  - 自動備份的 meta 多記 `cur`（現在存的檔案，另存過就是新檔）和 `stamp`；恢復的文件直接儲存寫回 `cur`，而且一定先問（`h.recovered`）。
  - `handle.locked`：`true` 是用密碼開的，`'perm'` 是限制編輯，兩種都會先問並說明。
  - main.js：`realpath`（捷徑指向的檔案）、唯讀檔不寫、原檔備份最多 2 GB、錯誤訊息說明備份在哪裡。
- **不變的**：Claude 增益集的 `pdf_save_as` 仍只另存；`file:save-as` 仍擋另存到原檔。
- 測試：`save-over.mjs`。

### 3.9.47 排列頁面的大圖預覽（v4.22.0）
- 使用者要求：「鼠標在頁面上時需要有大圖視窗可以預覽」。
- `openArrange` 裡的 `#arPeek`（`.ar-peek`，`position:fixed`、`pointer-events:none`，z-index 95 高於 `.mask` 的 80）：
  - 沒有在拖曳時，`pointermove` 走 `hoverAt`：停在同一頁 350 ms 後 `showPeek`；滑鼠用觸控時不顯示。
  - 大小：高度最多 720 px（視窗高度減掉邊距），寬度放不下時依頁面比例縮小；放在卡片左右空間較多的一側，上下夾在視窗內。標籤和卡片一樣是「第 N 頁（原 M）」。
  - 圖片用 `bigImg`（這個視窗自己的快取，關掉就清掉；不放進 `thumbCache`，那個快取不會清）。
  - 收起：離開格子、格子捲動、按下滑鼠（開始拖曳）、`update()`（順序變了，卡片換了位置）、關閉視窗。
- 測試：`arrange-pages.mjs`（大圖出現、是哪一頁、不蓋住卡片、在視窗內、換頁跟著換、離開收起、按下與拖曳時不顯示）。

### 3.9.48 多個檔案一起轉存圖片（v4.23.0）
- 使用者要求：「多開檔案時可以選擇同時多個檔案一起設定轉存圖片」。
- `openExportImages`：`files` 是開著的檔案（`docs` 裡有頁面的），目前的檔案排第一並勾選（頁面＝`selectedPages()`），其他的預設不勾、頁面全選。
  - 每個檔案：`{doc, name, pages, n, sel, custom, on, current}`；`F` 是頁面格子顯示的檔案，點 `#exFiles .nm` 換 `F`（`buildGrid` 重建格子）。
  - 其他檔案的縮圖用這個視窗自己的 `thumbs` 快取（關掉就清掉）；目前的檔案仍用 `pageThumb`。
  - 共用：格式、DPI、命名、補零、輸出資料夾、子資料夾、同名處理。檔名的 `{檔案名稱}`、`{總頁數}`、補零位數、子資料夾名稱都依各自的檔案（`fillTemplate` 多了 `name`）。
  - 重複檔名檢查跨檔案；勾子資料夾時只在同一個子資料夾內比。
  - 只有一個檔案時沒有 `#exFiles`，其他都和以前一樣。
- `runImageExport(st, jobs)`：一個檔案一個 job，依序轉存；每個 job 寫之前才 `export:plan`，所以後面的檔案看得到前面寫出的檔案（自動加編號、略過都對）。分頁在轉存前被關掉就跳過並提示。完成視窗的輸出位置：只有一個資料夾就是它，否則是上層的輸出資料夾。
- `exportSize`、`renderForExport` 多了 `pages`（預設 `S.pages`）。
- **審查後補強**：
  - 替沒勾的檔案選了頁面（點頁、〔全部〕、範圍）就自動勾選它（`picked()`），不會被默默略過；〔全不選〕不會勾。
  - 預覽環境的 ZIP：`zipPaths(jobs)`，多個檔案時一個檔案一個資料夾，同名的檔案資料夾加「 (2)」；同一資料夾裡重複的檔名加「 (2)」，解壓縮時不會互相蓋掉。重複檔名的提醒也改成依各自的 ZIP 資料夾判斷。
- 測試：`export-multi.mjs`（含 review 項目）。

### 3.9.49 開啟 PowerPoint／Excel 檔（v4.24.0）
- 使用者要求：「要可以直接開PPT跟Excel的檔案／並可以轉存成PDF」。做法和開啟 Word 檔（3.9.35）相同：轉成 PDF 開成分頁，〔另存新檔〕存成 PDF。
- `word.js`：
  - `officeKind(file)` → `word`／`ppt`／`excel`／null；`OFFICE_EXT`、`PPT_EXT`（pptx pptm ppt ppsx ppsm pps potx potm pot odp）、`XL_EXT`（xlsx xlsm xlsb xls xltx xltm xlt ods；不含 csv）；`OFFICE[kind]` 有 `label`、`exe`。
  - `officeVersion(run, kind)` 讀 `HKCR\<程式>.Application\CurVer`（`wordVersion` 是它的 Word 版）；`stopOffice(run, since, exe)`（`stopWord` 是 WINWORD.EXE 版）。
  - `officeToPdf({file, kind, version, run, job, killWord})`（`wordToPdf` 是 `kind:'word'` 的它）：一樣先複製到 `pdfe-word-*` 暫存資料夾。PowerPoint、Excel 的 zip 格式（.pptx、.xlsx 等）若是 OLE 容器（`D0 CF 11 E0`）、裡面有 `EncryptionInfo` 而且沒有 `DRMEncrypted…`（`passwordZipKind`），就是有密碼，直接回 `password`，不啟動程式（PowerPoint 會跳出問密碼的視窗）。公司的權限保護（IRM）檔、改了副檔名的舊檔照常交給程式；Word 檔不做這個檢查（假密碼已經會立刻失敗）。舊格式（.ppt、.xls）照常轉：有密碼的舊 .ppt 會等 PowerPoint 問密碼，只能〔取消〕或等 10 分鐘逾時。
  - `PPT_PDF_PS`：PowerPoint 全電腦只有一個，腳本拿到的可能是使用者自己開著的那個。所以：開始時記下 `Visible`（0＝為了自動化而啟動的），`DisplayAlerts` 與 `AutomationSecurity` 改完一定還原；`Presentations.Open($in, -1, 0, 0)`（唯讀、不開視窗）、`SaveAs($out, 32)`；只有在是自己啟動的而且沒有其他簡報開著時才 `Quit()`。
  - `XL_PDF_PS`：Excel 每次都是自己的程式：隱藏、`DisplayAlerts`／`AskToUpdateLinks` 關、`AutomationSecurity = 3`、`EnableEvents` 關；`Open-Book` 以名稱經 InvokeMember 呼叫 `Workbooks.Open`（UpdateLinks 0、ReadOnly、假密碼 `pdfe-no-password`、IgnoreReadOnlyRecommended、Notify／AddToMru 關），不能這樣呼叫時才用 `Open($path, 0, $true)`；`ExportAsFixedFormat(0, $out)` 轉出整本活頁簿；`Close($false)`、`Quit()`。
  - 錯誤訊息有「password／密碼」就回 `password`，訊息說「請先在 PowerPoint／Excel 裡移除密碼」。
  - 程式拒絕呼叫（`80010001`／`8001010A`：使用者的 PowerPoint 有對話框開著）時說「請先在 PowerPoint 裡關閉對話框，再開啟一次」。
  - `stopOffice`（取消、逾時）不結束有視窗的程式：PowerPoint 只有一個，轉換中使用者開的簡報會進到這個隱藏的程式，它就有視窗了，結束它會丟掉使用者的工作。
  - PowerPoint 腳本結束時要「開始時是隱藏的、現在仍是隱藏的、沒有其他簡報」才 `Quit()`。取消或逾時時 PowerShell 被結束，它的 finally 不會跑：若用的是使用者的 PowerPoint，`DisplayAlerts`／`AutomationSecurity` 會留到它重開（已知限制）。
  - Excel 的備用 `Open(, 0, , [Type]::Missing, 'pdfe-no-password')` 也帶假密碼。
- `main.js`：`word:open` 依 `officeKind` 檢查該程式的版本（14 以上），沒有就說「開啟 PowerPoint 檔需要這台電腦裝有 Microsoft PowerPoint」；`pdfArgs` 用 `OFFICE_EXT`；〔開啟〕的篩選多了「PowerPoint 簡報」「Excel 活頁簿」。
- 畫面：`openWordPath` 改名 `openOfficePath`，`officeApp(p)` 決定字樣（視窗標題「開啟 PowerPoint 檔」、來自網路的詢問、完成提示、逾時、錯誤、拖進不在電腦上的檔案、比對／合併時的提示、直接儲存不能存回的原因）。`S.handle.word` 仍代表「從 Office 檔轉成的」。批次處理略過時說「Word、PowerPoint 或 Excel 檔」。歡迎畫面寫「PDF（或 Word、PowerPoint、Excel 檔）」。
- 測試：`office-main.mjs`（officeToPdf：種類、兩個腳本的內容、副本、密碼、失敗、取消與逾時關掉對的程式、wordToPdf 照常）、`open-office.mjs`（假的 word:open：沒有程式時的訊息、分頁名稱與頁數、原檔不動、同檔切換分頁、直接儲存的原因、轉換中視窗與取消、密碼、來自網路、郵件附件）。在真的 Windows＋PowerPoint／Excel 上還沒有實測。

### 3.9.50 可搜尋 PDF（v4.25.0）
- 使用者選了建議清單的第 1 項「掃描檔存成可搜尋 PDF」。〔輸出 ▾〕→〔可搜尋PDF〕（`actions.ocrPdf` → `showSearchable()` → `makeSearchable(v)`），一個 `mutate`（一步復原）。
- 辨識：`ocrRead(w, img, vert, {stale, onPass, quick})`（原本 `ocrPasses` 裡的多輪辨識抽出來；quick 只讀原圖一次）。`scanImage(pj)` 用 300 dpi（每邊最多 4000 px）、留 24 px 邊、不畫註解。`ocrScanDoc(src, list, o, step, stop)`：先用 `pageTextKind` 分類（`none`／`hidden`（已有看不見的文字）／`shown`；頁首頁尾 PDFE_HF 的字不算，但它的位置 `keep` 會讓壓在上面的辨識字被丟掉，`ocrLineKeep`），最多 2 條（核心數一半）Tesseract worker；worker 要等手上的辨識結束才 terminate（不然 postMessage null）。
- 文字層：`ocrLayerFont(doc)` 是 Type0／Identity-H、CIDFontType2（`app/fonts/blank.ttf`，CIDToGIDMap 全指到 glyph 1）、ToUnicode 256 段 bfrange；字碼就是 UTF-16。`writeOcrLayer`：`/PDFE_OCR BMC … EMC`、`3 Tr`、資源名 `PDFE_OCRF`。pdf.js 的斷行規則決定了寫法：每行一個 `Tm`（每字各自小角度的 Tm 會每字斷行）、中文字併成一段、水平或垂直的行每段自己的 `Tz`，斜的行（|角度| ≥ 0.01 rad）整行一個 `Tz` 加 TJ 位移；小於 0.01 rad 當作水平，大於 0.2 rad 的行丟掉。`ocrLayerLines` 把半形標點在中文後改全形，只有兩邊都不是中文時才補空格。重新辨識先 `cutMarked(…, 'PDFE_OCR')`，再用 `removePageText(…, {invisibleOnly:true})` 拿掉別的程式留下的看不見文字。
- 批次：`BATCH_JOBS.ocr`（`_可搜尋`），選項 `#btDir`／`#btWay` 預設讀 `spdfPrefs()`（`pdfeditor.ocrpdf.v1`），沒有掃描頁就略過不存。
- 測試：`searchable-pdf.mjs`。

### 3.9.51 註解清單（v4.25.0）
- 使用者選了建議清單的第 2 項。側欄〔註解〕：`buildAnnsPanel()` 只在第一次建標頭（`#anQ` 搜尋、`#anType`、`#anAuthor`、`#anSort`（page／time）、`.an-count`「共 N 筆，顯示 M 筆」、`[data-an="export"]`），之後只換選項與清單（輸入框不失焦）；篩選狀態在 `AN`。
- `getAllAnns` 多了 `kind`（不含作者的類型名）、`color`、`irt`（回覆對象 id）、`quads`（標示範圍，畫面座標）。`annListRows()`：頁碼順序，回覆接在被回覆的後面（`depth`），螢光筆等用 `pickTextIn` 取標示的字。依時間排序時是平的清單、新到舊。
- 點一筆：`scrollToPage`、`setTool('select')`、下一幀 `selectAnnot`；便利貼再 `openNoteById`。清單用 `getAnns`（隱藏或鎖定圖層的不列）。
- 匯出（`annExportMenu` 在 `#toolMenu`，`data-ex`）：txt（`<檔名>_註解摘要.txt`）、csv（BOM、CRLF、全部欄位加引號，回覆的類型寫「（回覆）」）、pdf（`annSummaryPdf`：A4、思源黑體子集、依頁分組、色條，`openInNewTab` 後標成未存）。都只匯出清單目前顯示的。PDF 裡不要用思源黑體沒有的符號（例如 ↳）。
- 測試：`ann-list.mjs`。

### 3.9.52 扶正掃描頁、去除黑邊（v4.26.0）
- 使用者選了建議清單的第 3 項。〔左轉 ▾〕（`ACTION_MENUS.rotate`）→〔扶正掃描頁〕（`actions.deskew` → `showDeskew()` → `makeDeskew(v)`），一個 `mutate`。選項存在 `pdfeditor.deskew.v1`（`dskPrefs()`：straight、edges）。
- 哪些頁：`isScanPage`：`pageTextKind` 不是 `shown`，而且 `imageBoxesOf` 的圖片面積至少半頁。
- 量測（`dskAnalyze(pj, o)`）：頁面畫成長邊 1400 px（`dskDraw`，不畫註解）→ 灰階 `grayOf`。
  - 歪斜 `skewOf(G, skip)`：深色點（< 128，不含 `edgeDark` 找到的邊緣黑區、四周 2%）在角度 a 下投影到列與欄，計數平方和最大的角度；先 ±10° 每 0.5°，再 ±0.5° 每 0.1°、±0.1° 每 0.02°。小於 0.1° 或沒有比 0° 好 4% 以上就當作正的。深色點太少或超過一半（照片）不判斷。角度以畫面為準，順時針為正。
  - 黑邊 `edgeBands`：在轉正後的圖上，`edgeDark`（從邊緣往內、深度不超過 20% 的連通深色點，灰階 < 90）；每邊每個位置的深度，至少 15% 的長度深度 ≥ 0.4%（至少 3 px）才算有黑邊（旁邊那條黑邊的角落不算）；稍微加寬（±4 px 取最大）再加 2 px。
- 寫入 `writeDeskew(doc, i, r, vp1)`：頁面自己的內容串流（頁碼浮水印 PDFE_HF 的串流留在外面）包成 `/PDFE_DSK MP q <每條黑邊一個 clip 路徑 W n> <轉正矩陣> cm … Q /PDFE_DSKQ MP`（兩個串流都標 `PDFE_DSK`）。轉正矩陣 = 頁面座標 → 畫面（vp1.transform）→ 以頁面中心轉 -deg → 回頁面座標；clip 路徑是轉正後畫面座標換回頁面座標。圖片本身不動；先前加的 OCR 文字層在裡面，一起轉。
- `dskScanDoc(src, list, o, step, stop)`：逐頁、每頁之間讓出一次；〔停止〕＝什麼都不改。
- 批次：`BATCH_JOBS.deskew`（`_扶正`），選項 `#btStraight`／`#btEdges`；批次進度字樣「分析第 N 頁」。
- 測試：`deskew.mjs`（歪 3° 加左、上黑邊；乾淨的掃描頁與文字頁不動；只有右黑邊的只裁不轉；/Rotate 90 的頁面；圖片位元組不變；黑邊處變白；再做一次說沒有；停止；目前這頁；批次）。`__pdfapp.dskAnalyze(pj)`、`dskBytes(u8)` 給測試用。

### 3.9.53 轉存 Word：保留原本版面（v4.27.0）
- 使用者問「轉存 Word 能不能一模一樣」，答覆可編輯和一模一樣要取捨後，使用者說「你自行判斷能一模一樣就好」。做法是 Acrobat「保留頁面版面配置」那一類：固定位置的文字方塊＋背景圖。
- 視窗：`#wdLay`（keep／flow，記在 `pdfeditor.wordlay.v1`，預設 keep）。keep 時藏起〔轉換方式〕（`#wdHowF`）與掃描頁辨識（`#wdOcrF`），一律用程式內建，`flattenForExport(…, {realText:true})`（我們的文字方塊寫成真正的文字），`builtinDocx(…, {layout:true})` → 每頁 `wordLayoutSection(page)`。
- `wordLayoutSection`：
  - 背景：pdf.js 以 300 ppi（每邊最多 5000 px）畫頁面，畫的時候把 canvas 的 `fillText`／`strokeText` 換掉：正立、由左到右的字（變換矩陣 a > 0、b、c 幾乎 0）不畫，記下位置與 `fillStyle`（`cssHex`）；轉了方向的字照畫（留在圖裡）。整頁沒有墨就不放背景。pdf.js 用路徑畫的字（Type 3 等）不會經過 fillText，所以也留在圖裡。
  - 文字：`wordItems` 的片段，附近（基準線 ±0.35 字級、x 範圍內）有被攔下的字才轉成文字（顏色取最多的）；依基準線分行，間距 > 1.2 字級就分成不同的方塊（表格、欄）；片段間距 > 0.18 字級補空格。
  - `wlBox`：同樣式的片段併成一個 run；用 canvas `measureText` 量這些字在 Word 會用的字型（`wordFonts`）下多長，差距平均到每個字的字元間距（`w:spacing`，限 -0.3～1 字級），讓整行和 PDF 一樣長。方塊頂端 = 基準線 - 0.96 × 字級（`WL_TOP`，用 LibreOffice 量的；行高固定 1.2 × 字級時基準線約在那裡）。
  - 有看不見文字層的掃描頁：只有背景圖。
- `docxBytes`：section 有 `layout` 時邊界 0，一個段落裡放背景（`wp:anchor behindDoc="1"`，相對頁面 0,0）與每個文字方塊（`mc:AlternateContent` > `mc:Choice Requires="wps"` > `wps:wsp` 文字方塊，`wrap="none"`、內距 0、`wrapNone`）；文字方塊的段落關掉 autoSpaceDE／DN、snapToGrid（中英之間不自動加空、不對齊格線）。根元素多了 `wps`、`mc` 命名空間。
- 測試：`word-layout.mjs`：用 LibreOffice（`soffice --headless --convert-to pdf`）排版產生的 .docx，和原 PDF 比：每個字（`pdftotext -bbox`）在 3 pt 以內，頁面像素（50 dpi、3×3 模糊）差異大的不到墨量的 5%。`word.mjs`、`open-word.mjs` 一開始把選擇設成 flow（它們測一般段落）。
- 還沒在真的 Microsoft Word 上看過；Word 的固定行高基準線位置可能和 LibreOffice 差約 0.3 pt。

### 3.9.54 我的最愛、常用文件（v4.28.0）
- 使用者要「常用文件跟我的最愛，可以自訂快速連結的檔案，點了直接打開」，位置照我建議的：歡迎畫面（我的最愛 → 常用文件 → 最近開啟）、〔開啟 ▾〕→〔我的最愛〕〔常用文件〕、分頁右鍵選單。
- 我的最愛：`favFiles`／`saveFavs`／`addFav`／`dropFav`／`toggleFav`，存 `pdfeditor.favs.v1`（`[{path, name}]`，`name` 空＝用檔名，最多 50），**會匯出**（不在 `SETTINGS_SKIP`）。`showFavorites`：✎ 改名（就地換成 input，Enter／離開存、Esc 不改，空白＝回檔名）、↑↓、★ 移除、〔＋ 加入檔案…〕（`addFavFiles` 用 `DESK.openDialog`）。
- 常用文件：`addRecent` 也呼叫 `countUse`，次數記在 `pdfeditor.usage.v1`（`{key: {path, n, t}}`，Windows 路徑 key 小寫，最多 100 筆），在 `SETTINGS_SKIP`。`freqFiles`：n ≥ 2、不含我的最愛，次數多的在前；歡迎畫面列前 5 個（`FREQ_WEL`），`showFrequent` 列全部（〔清除紀錄〕）。
- 列表共用 `recentRows(list, kind)`（kind：recent／freq／fav → `data-recent`／`data-freq`／`data-fav`，每行前面有 ☆／★ `.rf-star`）與 `recentClick(e, lists, before, after)`。`openRecent(p, kind)`：檔案不在時 recent／freq 照舊提示並移除；fav 用 `favGone` 問「從我的最愛移除／重新找檔案…」，重新找的保留位置與名稱。`markGone` 非同步把不在的我的最愛標灰（`.rf-gone`）；視窗回到前景（`focus`）且歡迎畫面顯示時重畫一次。
- 分頁右鍵（`showTabMenu`）：有 `handle.path`（不是復原的）就有「加入我的最愛／從我的最愛移除」。
- 測試：`favorites.mjs` **不用 Electron**：在 Playwright 的 Chromium 開 `app/index.html`，`window.desktop` 換成替身（假磁碟 `__FS`、開檔對話框回傳 `__pick`、`readFile` 給 sample.pdf）。找不到 Chromium 會說 skipped（可設 `PW_CHROMIUM`）。這版是在沒辦法下載 Electron 的環境做的，Electron 的全套測試沒有跑。

### 3.9.55 重新編輯文字方塊不再變全白（v4.28.1）
- 使用者回報：雙擊文字方塊改字，方塊變一整塊白（照片上沒有底色、白色字的方塊）。原因：`openTextEditor` 用 `.tbveil`（預設 `background:#fff`）蓋住舊的樣子，連底下的照片一起蓋掉。
- 修正：`editTextBox` 開好編輯器後呼叫 `veilWithUnder(i, id, box)`：用移動物件時的 `prepUnder`（pdf.js 以 ENABLE_STORAGE、這個註解標成 deleted 重畫整頁，和頁面 canvas 同解析度）裁出方塊那一塊放進 veil，veil 改透明。還沒畫好前先用白色 veil（通常雙擊前第一下已選取，`prepUnder` 已先畫好）。
- 頁面上我們寫進內容的文字（`editOwnText`／`editPageText`）照舊用取樣的底色。
- 測試：`textbox-reedit-veil.mjs`（Chromium＋替身，`_browser.mjs` 是共用的替身；藍色色塊上的白字方塊，重新編輯時 veil 是底下的藍色、沒有舊字）。

### 3.9.56 文字辨識：中文被讀成英文（v4.28.2）
- 使用者回報：掃描合約（明體字）框選一行地址或一個姓名，整行被讀成英文字母和符號。重現：`eng+chi_tra`（英文在前）讀這種字，整行被當成拉丁字母；`chi_tra` 單獨或在前就讀對，但英文、Email 變差（`Email:`→`Emait:`、`No.`→`NO.`），所以不改語言順序。
- 判斷（`ocrForeign`）：一行裡有英文字母的字詞，每個字母寬 ≥ 行高 0.7、信心度 < 72 → 這行其實是中文。量過：誤讀的字詞每字母 0.75～1.24 行高、信心度 9～68；真的英文窄（0.4～0.66），或寬（www 1.12、mm 1.23、OK 1.03）但信心度都 ≥ 84。
- 處理（`ocrRead` 的 `alt` 選項）：有這種行時用只有 `chi_tra` 的 worker（框選：`ocrAltWorker`，`OCR.alt`，第一次用到才建；可搜尋 PDF：每條 lane 各自 lazy 建，結束時一起 terminate），用同一個 psm 重讀同一張圖，`ocrMergeAlt` 把那些行換成同位置（y 重疊過半、x 有交集）且有中文的行；文字、字型頁的字元（`ocrSymbols`）、weight、信心度（各行依字數加權）一起換。換進來的行用 `ocrLineText` 去掉行尾中文後的半形 . , 與不成對的 ) ] }。
- 框選只有一行（`ocrLineCount` ≤ 1）時多讀一次 psm 7（單行），weight 較高才用。
- 可搜尋 PDF 整頁讀時上下文多，回報的那份原本就讀得對；新的判斷在那裡也會作用。
- 測試：`ocr-foreign.mjs`（Chromium＋替身）：`ocrForeign`／`ocrMergeAlt`／`ocrLineText` 用模擬資料；`fixtures/ocr-mixed.pdf`（虛構的英文、寬字母、Email、黑體地址）讀出來和修改前一字不差，而且沒有用到中文重讀。這裡沒有明體字型，明體的效果是用使用者的截圖在當次環境驗證（修改前是英文亂碼，修改後地址全對、姓名錯一字，截圖解析度低），截圖有公司資料，沒有放進專案。

### 3.9.57 直書文字辨識（v4.28.3）
- 使用者要「直書的文字辨識也幫我檢查」。用黑體三欄段落、國字／阿拉伯數字地址、三字姓名、文泉驛段落，以及使用者截圖的明體字排成一欄（只在當次環境）測：段落、地址都全對；問題有兩個：
  - 短的直欄（姓名，框的高寬比 < 1.8）自動判成橫書，每字一行；指定直書時 `chi_tra_vert` psm 3 只讀對 1/3。
  - 明體一欄夾阿拉伯數字：psm 3 只對 10/17。
- 修正（`ocrRead`）：
  - 直書多讀一次 psm 5（一整塊直書），weight 較高才用：姓名全對。
  - `column`（只有文字辨識視窗的 `ocrPasses` 傳；可搜尋 PDF 不傳，因為它要直書的行來放文字層）且只有一欄（`ocrLineCount` ≤ 1）時，`ocrColumnAcross` 用 `OCR.alt`（`chi_tra`）psm 6 橫著讀，每行 ≤ 4 字才算一欄，接起來；weight 較高才用。明體 16/17；黑體地址這樣讀會少第一個字，weight 較低所以保留直書的結果。
  - `readRegion`：沒指定方向而讀成橫書、每行剛好一個中文字（≥ 2 行）→ 接成一行、標成直書（`OCR.dir = 'v'`）。
- 可搜尋 PDF 的直書也多了 psm 5：對照舊版，黑體地址「一百號」由錯變對，其他相同；明體那一欄兩版都有幾個字錯（整頁讀沒辦法用橫讀一欄的方法）。
- 測試：`ocr-vertical.mjs`（`fixtures/ocr-vertical.pdf`，虛構的黑體內容）。

### 3.9.58 文字辨識：中文被讀成數字或符號（v4.28.4）
- 使用者回報：掃描合約上「(連絡人：姓名 電話)」框選辨識，姓名被讀成「% 8 %」。3.9.56 的判斷只看英文字母、寬度和行高比；這行有括號，行高被撐高，誤讀的字只有 0.5 行高寬，所以沒抓到。
- `ocrForeign` 改成回傳 Map（行 → 可疑字詞，`ocrSuspects`）：字詞沒有中文、不只是括號冒號逗號等標點、信心度 < 72，且（每字元寬 ≥ 0.7 個中文字寬）或（1～2 個字元、不是純數字、整個字詞寬 ≥ 0.7 個中文字寬，如 % 5% #2）或（這行有中文且信心度 < 40）。中文字寬：這行讀出的中文字（`ocrSymBoxes`）寬度的中位數，沒有就用行高。真的數字（電話）信心度高、不會被當成可疑。
- `ocrMergeAlt`：這行沒有信心度 ≥ 72 的英文單字（兩個字母以上）→ 整行換成中文重讀的那幾行（3.9.56 的做法；誤讀也可能信心度高，例如「之」讀成「2」80%，逐字換不到）；有英文 → 用中文重讀的字寬重新判斷可疑字詞，相鄰的連成一段，換成中文重讀在同一位置（中心 x 在範圍內、中心 y 在行內）的字元，其他字詞照舊（`Email:` 不會變 `Emait:`）。
- 測試：`ocr-foreign.mjs` 加了括號姓名電話（整行換）與中文夾 Email（只換 %）兩種模擬資料。使用者截圖在當次環境驗證（姓名由符號變成中文，三字對兩字，截圖解析度低），沒有放進專案。

### 3.9.59 壓縮另存（輕量化）（v4.29.0）
- 使用者要「另存新檔可以壓縮檔案大小、讓檔案輕量化」。原本的 `showCompress`（3.9.40 壓縮另存）只在〔輸出 ▾〕。
- 〔另存新檔 ▾〕（`ACTION_MENUS.savem`）加〔壓縮另存〕（`compressPdf`）；`savem` 在 `FIXED_MENUS`，主按鈕仍是另存新檔。
- `showCompress`：先 `readyToSave()`（收尾編輯中的東西、塗黑未套用的提醒）；有簽章先問。選項記在 `pdfeditor.compress.v1`（`{flat, q, slim}`）。圖片品質多了 `none`（不縮小圖片；每頁轉成一張圖時不能選）；「輕量化」勾選框（`slimDoc`）。壓縮完先開「壓縮完成」視窗（原本 → 壓縮後、小了幾 %），按〔另存〕才 `DESK.saveAs`；壓縮時文件變了就不存。
- `slimDoc(doc)`：刪頁面的 `/Thumb`、`/PieceInfo` 與目錄的 `/PieceInfo`；沒有 `/Filter`（也沒有 DecodeParms）、≥ 256 bytes、不是 Metadata／XRef／ObjStm 的 stream 用 `CompressionStream('deflate')` 壓，小 10% 以上才換。之後 `pruneUnused` 丟掉沒人用的物件（縮圖、PieceInfo 的內容）。有簽章的不做。
- 測試：`compress-slim.mjs`（Chromium＋替身；`_browser.mjs` 的替身多了 `saveAs`，存的內容在 `window.__saved`）：選單、勾選、先顯示大小、取消不存、記住選擇、輕量化後縮圖／PieceInfo 不見、文字 stream 壓過、圖片不動、文字和原檔一樣、選螢幕瀏覽時圖片變 JPEG、文件不變。`compress.mjs`（Electron）配合多按一次〔另存〕，這個環境沒辦法跑 Electron，沒有執行過。

### 3.9.60 壓縮另存：壓到指定大小以下（v4.30.0）
- 使用者要「指定壓到幾 MB（例如 25 MB 以下），MB 數可以自己調」，因為「有些平台上傳檔案容量限制，想做到比較精細的壓縮，讓檔案可以剛剛好上傳」。
- `showCompress` 多了「壓到指定大小以下：`#cpMB` MB」（`#cpTgt`），勾選時圖片品質（`#cpQ`）不能選；偏好 `pdfeditor.compress.v1` 多了 `tgt`、`mb`（預設 25）。原本的壓縮流程抽成 `compressOnce(flat, preset, slim, step)`。
- `compressToTarget(flat, slim, limit, step)`：保留文字先試圖片不動（只輕量化）；再試最強的（`compressLevel(flat, 1)`：保留文字 60 dpi／40%，每頁一張圖 40 dpi／35%），還是太大就回 `missed`；否則在 level 0～1 之間二分（`compressLevel`：保留文字 300→60 dpi、0.85→0.40；每頁一張圖 150→40 dpi、0.75→0.35），最多 9 次，壓到上限的 97% 以上就停。測試裡上限 0.8 MB 的結果用了 97.9%。
- 上限 = MB × 1,000,000（上傳平台的算法，比 1,048,576 嚴格），視窗裡的大小也用這個算法（`mb6`，兩位小數，小於 0.1 MB 用 KB），另外列出位元組數和 Windows 會顯示的 `fmtBytes`。原檔已經在上限以下：直接提示，不壓縮。壓不到：「壓不到指定大小」視窗，保留文字時可以〔改用每頁轉成一張圖〕重來，或〔仍要另存這個版本〕。
- 測試：`compress-target.mjs`（Chromium＋替身；約 18 MB、雜訊圖片的檔案）。`_browser.mjs` 的 `saveAs` 替身改存 Uint8Array（大檔轉成陣列會讓頁面記憶體不夠），`compress-slim.mjs` 配合。

### 3.9.61 有密碼的 PDF 存檔後保留開啟密碼（v4.31.0）
- 使用者：「受密碼保護的 PDF 還是可以輸入密碼開啟」——存出來的檔案還是要密碼。原本用密碼開的檔案存出來就沒有密碼了。
- `pdfcrypt.js`：`fileKey(enc, id0, password, out)` 在 `out.as` 記下是開啟密碼（'user'）還是權限密碼（'owner'）；`decryptPdf` 回傳多了 `as`。
- `readablePdf` 的 withPassword 結果多了 `password`、`as`；`openInNewTab` 記在文件物件上：`d.pw`、`d.pwAs`、`d.keepPw`（null＝還沒問）。只在記憶體，不進 localStorage、備份、設定檔；移到新視窗時跟著 adopt 帶過去。
- `lockChoice(d)`：第一次存檔時問（保留密碼／不要密碼；用權限密碼開的只能不要密碼，指向〔加密另存〕）。`lockOut(bytes, d)`：保留時 `DESK.encryptPdf(bytes, {user:pw, owner:pw, allow:全部})`。用在 `saveAsNew`（prune 之後）、`saveOverRun`／`writeOver`（保留密碼時不再警告「不會有密碼」，存完 `h.locked` 仍為 true）、`showCompress`（`compressOnce` 的結果都經過 `lockOut`，所以壓到指定大小時算的是加密後的大小）。提示多了「（保留原本的開啟密碼）」，顯示久一點。
- 原本的權限限制（P）不保留：權限密碼不知道，用開啟密碼當權限密碼、全部允許。
- 測試：`keep-password.mjs`（Chromium＋替身；`_browser.mjs` 的 `crypt:true` 讓 decryptPdf／encryptPdf 用真的 pdfcrypt.js，另外多了 `saveOver` 替身存到 `window.__over`）：問一次、保留後檔案要 secret、第二次不問、直接儲存與壓縮也加密、不要密碼存成沒密碼、權限密碼開的只能不要密碼、取消不存、localStorage 沒有密碼。`pdf-decrypt.mjs` 照樣通過。

### 3.9.62 證件影本、灰階、紙張大小、文件屬性、轉存文字（v4.32.0）
- 新增 documentAction、toolDialog、saveOutput。mutate 的 createName 選項只建立未儲存的新分頁。證件影本固定 85.6 × 54 mm，浮水印畫進照片。
- resizeSheets 用原裁切框剪裁，再套等比矩陣。turnAnnotDict 的 scaleOnly 不改共用外觀。convertGray 寫入 DeviceGray 影像。cleanPrivateData 清理參照並移除未使用物件，不會清除正文或註解內文。
- pagePlainText 共用文字辨識的原文排序，另收 FreeText。測試見 document-tools.mjs。可用 PDFE_TEST_JOBS 指定同時執行的腳本數（預設 1，上限 8）。

### 3.9.63 信紙抬頭、書籤目錄、修復、長圖、Bates 編號（v4.33.0）
- letterhead 依視覺座標加圖文，整頁信紙使用透明圖片。bookmarkContents 讀取 bmRead、bmTarget，以 addAnnot 寫入連結。exportLongImage 逐頁繪製，限制高度。
- mutate 的 source 選項只處理選取的外部檔案，回傳新位元組。repairPdf 重建一般交叉參照表，不復原遺失物件。batesFiles 依畫面順序連號後包成 ZIP。測試見 publishing-tools.mjs。

### 3.9.64 本機朗讀、文字檔轉 PDF、簽名去白底、打勾（v4.34.0）
- readAloud 只使用 speechSynthesis 的 localService 語音，優先 zh-TW，逐頁拆句，關閉對話框即取消。importParagraphs 用未掛載的 template 解析 HTML，只讀文字。importTextPdf 用思源黑體子集排版。
- signatureImage 先轉透明再 trimCanvas，沿用 placeSignature。checkmark 經 mutate、inkAnnotParts、addAnnot，支援復原與圖層。withDefaultBinds 保留使用者原有的 Ctrl+Shift+K 指派。測試見 reading-tools.mjs，朗讀用替身。

### 3.9.65 工作台改版、工具搜尋、拍照掃描與辨識強化（v4.35.0）
- app/studio.css 接續原樣式。findTools() 共用 ACTION_MENUS、actions、setTool()、showTab()，Ctrl+K 讓位給已自訂的按鍵。書籤和檔案資訊有跨工具入口。功能清單與邊界見 docs/pdf-tools.md。
- scanPdf() 僅在使用者點按後請求相機，不取音訊。關閉或取消後停用串流、釋放縮圖，最多 50 頁，輸入長邊上限 3200 px。trimPages() 用低解析度預覽偵測白邊，visToPdf 轉回 CropBox。rasterPages() 共用灰階、彩色平面化，以上均經 mutate()，不負責安全塗黑。
- ocrTitles() 對橫書細讀漏掉的標題做單行重讀並換算座標，ocrColumns() 判斷跨列欄距。保留既有離線引擎與直書路徑。
- Windows 測試環境、字型套件與原 22 支測試修正見 tests/e2e/WINDOWS.md。

### 3.9.66 PP-OCRv5 mobile 與 Tesseract 雙引擎（v4.36.0）
- app/ocr/paddle-worker.mjs 在獨立 Worker 載入隨附的偵測與辨識 ONNX、字典和 ONNX Runtime Web 單執行緒 WASM。來源和授權見 app/ocr/ppocr/NOTICE.md。模型按需載入，閒置 90 秒釋放。快速／仔細的偵測長邊上限各為 960／1280 像素。
- app/index.html 的 ppRead 共用佇列，影像留在本機。設定鍵 pdfeditor.ocrEngine.v1，預設 tesseract。框選優先用 PDF 原文，切換引擎會重讀影像。可搜尋 PDF 使用原圖的 24 px 邊界與既有 mutate 寫入流程，搜尋依引擎分開快取。CTC 字元框是估計值，複雜版面、手寫、直排及標點仍需人工核對。
- tests/e2e/ppocr.mjs 跑真實模型、離線切換、搜尋、重新啟動和可搜尋 PDF。打包時請保留 ort.wasm.bundle.min.mjs 和 ort-wasm-simd-threaded.wasm。
- 測試等待實際的編輯器、比對結果與渲染完成狀態。claude.mjs 保留模擬另存對話框的 Promise，避免重載前被垃圾回收提早結束 IPC。

### 3.9.67 框選原位改字與本機字型比對（v4.37.0）
- app/index.html 的 editReadRegion 從文字辨識視窗銜接既有文字編輯器。regionLine 還原同一行的項目，selectRegionText 反白框選部分。框選時可對 PDF 標準字型使用已安裝且能嵌入的對應字型。
- 掃描件由 scanFace 比對本機字型，scanPlacement 依墨跡與字寬估算位置及字級。coverScanText 在既有 commitPageTextEdit 的 mutate 內蓋底並寫入新文字。底色僅適用於單色背景，圖片本身不會被刪除。跨方向、部分隱藏文字和圖片註解請分開處理。
- PP-OCRv5 mobile 的 readLine 對信心度偏低的橫書文字行，增加上下留白再辨識。僅在非空白字數相同、平均信心度提高且最低字元信心度未下降時採用，仍保留第一次偵測的幾何範圍。快速模式略過此步驟。
- 視窗與畫布使用現有 PDFE Sans，移除啟動時載入 Google Fonts 樣式表的請求。文字辨識的「字型」分頁保留原有線上字型比對選項。
- tests/e2e/region-edit.mjs 驗證框內局部替換、取消、掃描頁拖曳改字與字型比對、復原及原檔未變。ppocr.mjs 另檢查修改後不再搜到舊的隱藏文字。

### 3.9.68 預設使用 PP-OCRv5 mobile（v4.37.1）
- app/index.html 的 normalizeEngine 在未設定、無效或無法讀取偏好時使用 ppocr。保留 pdfeditor.ocrEngine.v1 現有的 tesseract 選擇，不在啟動時寫入預設值。引擎選單共用 engineSelect。
- app/ocr/paddle-worker.mjs 會縮小重試只偵測到碎片的大字橫向框選。雙欄長文在至少三行對齊且欄距足夠時按欄輸出，短表格維持逐列。直書的小標點合併至同欄辨識，橫書模式偵測到直排字串時按字還原座標。readLine 重讀若改字，該字信心度必須比原字高且至少達 75%。ocr-clear.mjs 和 ocr-vertical.mjs 直接測試新預設引擎。
- tests/e2e/ppocr.mjs 在未操作選單前直接辨識掃描頁，再驗證兩個引擎切換和重開後的偏好。ocr-foreign.mjs 明確選用 Tesseract 檢查它的中文補讀流程。

### 3.9.69 低解析度掃描件的標點辨識（v4.37.2）
- app/ocr/paddle-worker.mjs 的 readMarks 用於橫書的仔細辨識。trailingInk 在行尾取樣，限制補讀範圍不跨到相鄰欄位，辨識後縮回實際筆畫範圍。遇到中文字間異常空隙時，僅銳化辨識用的小圖。decode 會配對中文括號的寬度。快速模式略過補讀。
- 候選結果須保留既有文字與數字。S 與金額符號、百分比中的冒號與小數點須符合格式，且兩種取樣高度都讀到相同符號及數字才採用。嚴重模糊時仍可能分不清字形，未加入固定詞句替換。
- tests/e2e/ocr.mjs 檢查有雜點的會議紀錄全文。ocr-lowres.mjs 在離線環境逐行比對 22、18、15 像素各 10 行（忽略空白），另驗證編號、百分比、電子郵件、無標點行尾、可搜尋 PDF 隱藏文字層及原檔不變。

### 3.9.70 模糊掃描件的金額辨識（v4.37.3）
- app/ocr/amounts.mjs 由 paddle-worker.mjs 在橫書仔細模式呼叫，按數字高度、符號筆畫與相鄰字元判讀金額。複核時保留原數字，遇到可能的 S 或金額符號會比對相鄰數字的上下緣。符合常用金額格式且有筆畫證據才能調整分隔符，同步更新字元座標、單字及文字層。識別碼中的字母複核須兩次局部辨識都同意。reviewAmount 會把第一筆需要核對的數值傳回框選面板。快速模式和 Tesseract 不變。
- tests/e2e/ocr-amounts.mjs 以模糊、雜訊和 JPEG 壓縮樣本測試金額、識別碼、日期、不同數字格式、可搜尋文字層和原檔未變。低解析度仍可能混淆金額符號與數字，重要金額須核對原圖。

### 3.9.71 極模糊掃描件的金額符號（v4.37.4）
- 橫書仔細模式先保留首位 5，避免 readLine 只憑另一次整行辨識把數字改成 $。app/ocr/amounts.mjs 比對其餘數字的上下緣，只有首字上下都有突出的筆畫、信心度低於 95、剩餘金額格式合理時，才會嘗試 confirmDollar。
- 分兩種高度辨識整筆金額，再讀前兩個字元。兩次完整讀值都必須是 $ 加上原來的後續數字和分隔符，短讀也須相符，信心度足夠才更新首字及單字、整行文字。保留負號、後續字元及座標。證據不足時保留讀值，reviewAmount 傳回含 value 和選用 leadingFive 的物件。框選面板只顯示第一筆核對提醒，提醒不寫入文字層。
- tests/e2e/ocr-amounts.mjs 檢查原本的 30 筆金額與新增的 15 組 $／5 配對，另測試讀值互相矛盾、真正的數字 5、編號、可搜尋 PDF 和原檔不變。極模糊時仍可能讀錯或漏掉符號，請以原圖核對重要金額。

### 3.9.72 模糊金額的單字元複核（v4.37.5）
- v4.37.4 在兩個模糊測例把 -$8,743.21 和 -$7,650.38 的 $ 認成 5。首字的估計邊界可能包含負號尾端或切到貨幣符號，與後續數字合讀也可能偏向數字。框選範圍不同時，文字偵測框與筆畫落點會跟著改變。
- app/ocr/amounts.mjs 的 confirmDollar 先核對兩次完整金額。後續數字、標點不一致或首位 5 信心度高時保留原讀值。首位仍不清楚時，dollarOffset 在兩種對比門檻檢查數字上下緣之外的筆畫，依上下窄筆畫的中心調整單字元取樣位置。最多平移辨識圖帶上的 2 像素，實際文件及字元座標不變。複核時改變取樣高度，若符號不一致則保留原讀值並提醒核對。
- tests/e2e/ocr-amounts.mjs 已移除兩筆誤讀的例外。整頁、單獨框選末兩行、可搜尋 PDF 文字層都要正確區分 $ 和真正的首位數字 5。另用模擬讀值測試筆畫錯位、信心度不足、數字及分隔符不一致等情況。

### 3.9.73 模糊負金額的整筆複核（v4.37.6）
- 新增的 40 筆合成掃描金額在 v4.37.5 有 6 筆錯誤。4 筆 -$7,624.20 和 1 筆 -$2,647.93 的 $ 讀成 5，其中 1 筆也漏掉千分位逗號。另 1 筆 -57,624.20 的 5 正確，逗號卻讀成分號。負號旁的單字元偵測框容易切掉筆畫，部分「折讓」標籤也因模糊而殘缺，導致原本依賴金額標籤的標點檢查失效。
- app/ocr/amounts.mjs 的 reviewSigned 會檢查金額標籤旁或行尾帶正負號的金額，排除編號和百分比。保留原文的正負號，取樣時只讀後方的整筆金額。首位 5 的信心度低於 95 且上下都有對齊的筆畫，才考慮改成 $。
- 上下邊界各內縮 4% 和 6% 重讀，必要時再外擴 8%。複核結果至少兩次一致，每次首字信心度至少 55，其中一次至少 70。只有首字不夠清楚時仍可用前版單字元檢查。數字或符號衝突時保留原文並提醒核對。
- 如果上下的筆畫只在較低的對比門檻出現，且千分位標點正常，先沿用 confirmDollar 核對完整高度的讀值，避免切掉逗號下緣。仍未確認時才內縮 4%、6%、8% 重新辨識，三次都要一致且至少一次達 75。
- planRepair 先從原圖確認千分位的筆畫，等整筆複核通過後才一起套用標點及首字修正。保留原有的字元座標與搜尋文字層同步機制，沒有修改文件存檔流程。
- tests/e2e/ocr-amounts.mjs 第 11 至 14 頁以 4 組字級、模糊程度與固定雜訊重現上述 40 筆，核對框選結果及「仔細」模式的可搜尋文字層。另以模擬讀值驗證高信心度的 5、互相矛盾的讀值、缺少逗號筆畫等反例。
- 同一份離線測試 PDF 的 Windows 打包版比對結果為 34/40 → 40/40，前版的 30 筆仍全對。另 60 筆真實首位為 5 的合成對照組未誤改成 $，兩版都還有 4 筆標點差異，包括額外的句點及漏逗號又將小數點讀成冒號。這些數字只計算金額，不含旁邊的中文標籤。
- 另換金額和雜訊加測 40 筆，從 37/40 提升到 39/40，合計 157/170 → 165/170。尚有 1 筆 -$7,541.00 讀成 -57,541.00，兩種取樣高度的首字互相矛盾，框選時會提醒核對。可用 14 px 的 PDFE Sans、模糊 0.55 px、雜訊種子 3271，將「支出 -$7,541.00」放在第 5 行重現。不要依金額或標籤強制取代。
- 平行測試時不再依賴固定時間判斷編輯是否就緒。tests/e2e/edit-page-text-real.mjs 等待頁面與原文編輯框，tests/e2e/find.mjs 確認搜尋已找到第 4 頁，並等取代更新文件版本後才核對文字樣式。

### 3.9.74 介面整理：浮水印選圖、選單分組、焦點框（v4.37.7）
- 使用者要求檢查介面後，先修 4 項：圖片浮水印的選檔看不到、浮水印文字欄太窄、頁面區外圍的藍框、開啟／加頁 ▾ 太長。
- `showPageMarks`：全域的 `input[type=file]{display:none}` 會把 `#hfPic` 藏起來。改用 `#hfPicBtn` 觸發，`#hfPicName` 顯示檔名，`#hfPicDel` 清除。`#hfWm` 獨立一行。新增檔案欄位時都要注意這條全域樣式（`.doc-options` 內的除外）。
- `MENU_SECTIONS`＋`menuGroups(m)`：只決定選單怎麼分組顯示。`ACTION_MENUS` 的順序不能改，因為「上次用的功能」（`pdfeditor.lastact.v1`）記的是第幾項，新項目一律加在最後面，再寫進 `MENU_SECTIONS`。沒有分組的項目會列在「其他」；`menu:false` 的不顯示，只給搜尋工具用。
- 朗讀在〔輔助工具 ▾〕（`showAidsMenu` 的 `data-v="read"`），Bates 只在〔輸出 ▾〕。
- `studio.css`：`.viewer:focus-visible{outline:none}`。
- 測試：`ui-polish.mjs`（Chromium＋替身）。這版在沒有 Electron 的環境製作，只跑了用 Chromium 的 8 支測試和 `pdf-decrypt.mjs`，需要 Electron 的測試沒有執行。
- 檢查時另外發現的 4 項在 v4.37.8 完成（3.9.75）。

### 3.9.75 介面整理之二：更多選單、欄位樣式、搜尋面板（v4.37.8）
- **更多 ▾**：`hideUntilFits(bar, items)` 依序替放不下的按鈕加上 `.ovf`（隱藏），直到放得下。工具列由 `fitRibbon` 從最右邊開始收；檢視列由 `fitViewbar` 先走原本的 c1～c5，再依 `VB_MORE` 的順序收。`ResizeObserver` 看著兩條列和每個 `.grp`（▾ 按鈕的字會隨上次用的功能改變寬度）。`showMoreMenu` 用 `#toolMenu` 列出 `.ovf` 的按鈕，做的事和原按鈕一樣，▾ 按鈕的選單列在標題下（`MORE_HEADS`）。新增工具列按鈕會自動納入；檢視列要另外寫進 `VB_MORE`。
- **欄位樣式**：`studio.css` 的 `:where(select, input…)` 是沒有權重的基本樣式，只影響沒有自己樣式的欄位。不要在這裡加 min-height，會把已有樣式的欄位（例如頁碼框）撐高。
- **搜尋面板**：`#p-find` 固定有 `.fd-head`（`#fdQ`、`data-fd` 按鈕、`.fd-n`），結果畫在 `#fdList`。`#fdQ` 與 `#findQ` 內容同步；在面板輸入會把 `FIND.open` 設為 true，但不打開搜尋列。離開面板（`leaveFind`）時如果搜尋列沒開，就結束搜尋並清掉標示。輸入法選字中的 Enter、Esc 不處理。
- 檢視列的圖層按鈕拿掉，測試改點 `#side [data-tab="layers"]`；`actions.layers` 還在。貼上頁改成一般的 `.rb`。
- 測試：`ui-narrow.mjs`（Chromium＋替身）。`layers`、`layers-nested`、`layers-drag-undo`、`stacking`、`viewbar-narrow` 配合改過，但這版一樣沒有 Electron 環境，沒有執行；下次有環境時請先跑這五支和 `find.mjs`。

### 3.9.76 介面整理之三：選單鍵盤、視窗游標、選檔按鈕（v4.37.9）
- **提示與選單**：`.ctx` 顯示時（`style` 含 `display: block`）`.toasts` 的 z-index 降到 69，選單在上面。選單要用 `style.display = 'block'` 打開，這條規則才認得。`toast(msg, 'hint')` 是工具提示，同時只留一則。
- **▾ 選單的鍵盤**：window 的 keydown（capture）處理 `#toolMenu` 與 `#aidMenu`：↑ ↓ Home End Enter Esc；其他鍵先關選單再照常執行。`menuBtn` 記住是哪個按鈕打開的，Esc 後焦點回到它；焦點在 ▾ 按鈕上按 ↓ 會打開選單。
- **視窗的焦點**：`openModal` 在 `onOpen` 之後，如果焦點還不在視窗裡，第一個欄位是文字類就放進去並全選，否則放在 `#modal` 本身（避免 Enter 誤按主要按鈕）。同一個 capture keydown 讓 Tab 不離開視窗。`modalFrom` 記住原本的焦點，`closeModal` 還回去。
- **選檔**：`input[type=file]` 一律隱藏，`dressFiles(box)` 補上〔選擇檔案…〕與檔名；`toolDialog` 自動套用，其他視窗要自己呼叫。隱藏的必填欄位瀏覽器無法提示，由 `toolDialog` 檢查 `required`。
- **轉存成圖片**：820px 以下改成單欄；`showCur` 只捲頁面清單，不要用 `scrollIntoView`，會連外面的視窗一起捲。
- **顏色**：樣式裡的舊紅色改用 `var(--seal)` 或 `color-mix`；只有 `.pp-del` 和 `.guide-ghost.del`（刪除）保留紅色。
- 測試：`ui-details.mjs`（Chromium＋替身）。這版一樣沒有執行 Electron 測試；下次有環境時除了 3.9.75 列的，也請跑 `document-tools`、`publishing-tools`、`reading-tools`、`export-images`、`split-merge`。

### 3.9.77 介面整理之四：文字清晰度、分頁列、設定視窗（v4.37.10）
- **顏色**：白字的底色用 `--seal-fill`（滑鼠移上去用 `--seal-fill-h`），不要用 `--seal`：深色模式的 `--seal` 是淺藍，配白字看不清楚。`--seal` 只用在線條、圖示和文字。錯誤提示用 `--danger`。`--ink3` 加深到在淺色底上對比 4.5 以上，新的灰字請用它，不要再另外寫更淡的灰。
- **分頁列**：`.dtab-add` 是 sticky，`renderTabs` 依〔分頁數 ▾〕的寬度設定它的 `right` 和分頁列的 `scrollPaddingRight`，使用中的分頁才不會被蓋住。
- **設定視窗**：`.set-pane` 高度固定，內容較長時在裡面捲動。選項文字包在 `.so-l`，不會被旁邊的小字擠到斷行。
- **開檔提示**：`toastOpened` 看畫面上有沒有還在顯示的 `.toast.opened`，有就換成檔案數量。Word 等轉檔的提示（`said`）照舊各自顯示。
- 測試：`ui-readable.mjs`（Chromium＋替身），會逐字計算亮色、深色的對比。這版一樣沒有執行 Electron 測試；下次有環境時除了 3.9.75、3.9.76 列的，也請跑 `multi-tab`、`tab-list`、`tab-wheel`、`settings-file`。

### 3.9.78 編輯與選取的修正（v4.37.11）
- **沒改過就不寫入**：`openTextEditor` 打開時就用 `htmlToRuns(el)` 讀一次，存成 `edit.orig`／`TBE.orig`，離開時用同一個函式再讀一次比對。不要拿傳進來的 `lines` 直接 `JSON.stringify` 比對：欄位順序、小數位數都可能不同，v1.0.27 到 v4.37.10 因此每次都判斷成「有改」，把原文用別的字型重寫。文字方塊沒改時也不再產生一次修改。
- **Ctrl+A**：`selectAllObjects` 選取目前頁的物件；keydown 最前面先擋掉 Chromium 的全選（輸入欄除外）。焦點在 `#side` 時是全選頁面。
- **多選**：`addKey(e)`＝Shift、Ctrl 或 ⌘。Ctrl＋點連結仍是開啟連結；連結還沒讀完時，點到物件以選取物件為準。
- **縮圖的焦點**：`thumbClick` 每次都把焦點放到 `#side`；在頁面上按下滑鼠（`viewer` 的 pointerdown，capture）會把焦點拿掉，Delete 才不會變成刪頁。這兩個要一起保留。
- **符合頁面**：`fitScale` 把 `#hint` 的高度加回去，樣式列出現或消失時縮放比例不變。
- **提示位置**：有 `#mask.show` 時 `.toasts` 移到最上方。
- **文字檔換行**：`breakRuns(chars, widths, max)`，避頭尾用 `NO_LINE_START`、`NO_LINE_END`；比一行還長的字才從中間切開。
- **證件影本**：照片等比縮放、置中，留白處是白色。
- 測試：`ui-editing.mjs`（Chromium＋替身；加 `text` 或 `rest` 只跑一半）。`document-tools.mjs` 的證件影本檢查配合 v4.37.9 的選檔按鈕改過。這版一樣沒有執行 Electron 測試；下次有環境時請先跑 `edit-page-text`、`edit-page-text-fonts`、`region-edit`、`textbox-basic`、`textbox-size`、`align`、`object-group`、`bar-steady`、`links`、`document-tools`、`print`，再跑 3.9.75～3.9.77 列的。

### 3.9.79 刪頁與複製頁面不留、不夾帶內容；取代只換那幾個字（v4.37.12）
- **刪頁一律用 `removePages(doc, list)`，複製頁面一律用 `pageTaker(src)` → `take(out, list)`**，不要直接呼叫 `doc.removePage`／`copyPages`（`排列頁面`把同一批頁面移除再加回去例外）。pdf-lib 的 `removePage` 只把頁面從清單拿掉，`copyPages` 會沿著參照把別頁一起複製。
- `removePages`：先看書籤、其他頁的連結、`OpenAction`、命名目的地指到哪一頁，再移除。書籤指向刪除頁就移除；底下還有子書籤的章節留著，改指到第一個還在的子書籤。回傳 `{marks, links}`，訊息用 `wentToo()` 說明。`doc.getPages()` 在 `removePage` 之後還會回傳舊清單，要自己排除。
- `forgetPages(doc, refs)`：表單欄位（只在這些頁上的欄位整個移除，並拿掉 XFA）、結構樹（含 `/ActualText`、`/Alt`）、頁面物件本身，以及只有它們用到的物件。共用的圖片清單（有些程式每頁都列出全部圖片）用 `undrawn()` 找出沒有任何頁面畫的，從清單拿掉。檔案有讀不到的物件時只刪頁面自己的內容。
- `pruneUnused`（另存、壓縮、加密、列印都會經過）會用 `lostPages()` 找出不在頁面清單裡、但還有東西指著的頁面並清掉；書籤和連結不動。隱藏範本頁（`/Names /Pages`、`/Templates`）不算。
- `pageTaker`：用 `PDFObjectCopier`，先把其他頁面、它們的註解、只在那裡的表單欄位對應成 `null` 再複製。選取頁之間的連結改指到複製後的頁面，命名目的地改成明確的頁面；指到沒選的頁面的連結拿掉。`src` 只讀一次，分割成很多檔時共用。
- **取代**：`lineJob` 先試 `keepFontJob`。`pageGlyphs` 把 pdf.js 讀到的字形和內容串流的文字指令逐一對上（數量或字碼對不上就放棄，走原本整行重寫的方式）。`codesFor` 找原字型能不能寫新的字：同一頁或其他頁出現過的字碼，或沒有內嵌的標準字型。寫不出來才由 `gapPiece`／`pieceFont` 換字型，寫在同一個文字指令的位置，顏色、粗細、間距沿用；同一次取代共用一份內嵌字型。每個指令結束的位置和原本一樣，所以後面的內容不會移動。同一行後面的字跟著移，遇到超過一個字寬的空白就停（表格欄位留在原位）。
- 取代後的字不再是我們自己的文字區塊（`PDFE_Text`）。內嵌新字型要在讀內容之前做：pdf-lib 加字型時會在內容前後包一層 `q`／`Q`，位置會偏。
- **沒改就不寫入**：`openLinkDialog`、`editProperties` 先和打開時比對。連結只改外觀時不動 `/Dest`。
- 測試：`page-leftovers.mjs`、`replace-keep-font.mjs`、`no-change.mjs`（Chromium＋替身）。`find.mjs` 的一項期望配合更新。這版把 28 支原本要 Electron 的測試用替身在 Chromium 裡新舊各跑一次比對；需要主程式的部分仍沒有執行。

### 3.9.80 選取文字、跨行搜尋、損壞檔案、比對對齊、表單換行（v4.38.0）
- **選取文字**：狀態在 `TS {i, v, C, lo, hi}`，一次選一頁。`textChars(i)` 由 `pageTextItems` 逐字算框（字寬用無襯線字型的比例，直書與旋轉走 `alongBox`），順序是檔案裡寫的順序，所以分欄會留在同一欄。`startTextSel` 只在按下的點落在字上才接手，否則或按著 Shift 就是原本的 `startMarquee`。`v` 是 `S.version`，修改後自動失效；`selectAnnot`、`setMulti`、`setTool` 都會取消選字。有選字時 Ctrl+C 和 Ctrl+X 都只複製文字，不會動到頁面。小工具列 `.tsbar` 滑鼠離遠就收起來，移回選取的字再出現。
- **跨行搜尋**：`nextLines(lines)` 找每一行接到哪一行（同方向、字級相近、同一欄、上一行要排滿；行距較大的像表格上下格要夠長才算）。`hitsAcross` 只回傳跨過行尾的結果，附 `parts`（每行一段）和自己的前後文 `ctx`／`cs`／`ce`。行尾中文直接相接，英文補空格，連字號有、沒有都試。取代時 `hitParts` 把新的字分給各行；其中一行換不了，整個結果都不換（`half`、`torn`），不會只換一半。
- **復原紀錄**：`packSteps`／`packDoc` 在修改後的空檔整理。一份文件沒整理的步驟超過 `STEP_ROOM`（32 MB）時，每一步改存成 `parts`：和其他步驟共用的片段，加上自己獨有的一小塊。**讀取一律用 `stepBytes(u)`，不要直接用 `u.bytes`。** 每個片段都是逐位元組比對過才共用。
- **比對**：`pairPages(a, b)` 先配對頁面再比。文字用詞的相似度（每頁都有的詞權重低），少於 15 個詞的頁另外看縮圖 `pageLook`；頭尾相同的先配，中間用動態規劃，剩下完全相同的算移動，其餘依序一對一比。
- **損壞檔案**：`openFile` 失敗時走 `cannotOpen`，空檔、網頁、不是 PDF 各有說明。`rebuiltPdf(bytes)` 是「修復 PDF」和開檔共用的：讀得到頁面清單就照原樣重建；讀不到就在檔尾補一份目錄，把找得到的頁面掛上去。頁面資料放在壓縮物件串流、又剛好被切掉的檔案救不回來。
- **表單**：`fittedField` 換掉 pdf-lib 的外觀產生：用 `breakRuns` 換行（標點不在行首），放不下就每次縮 0.5 到最小 5。畫外觀時暫時改 `/V` 和 `/DA`，畫完放回，所以存的值和原本的字級不變。一格一字的欄位照舊。
- **HEIC**：`whyNoPicture(file, other)` 看檔頭或副檔名判斷，所有選圖的地方共用；`HEIC_TOO` 讓選檔視窗看得到這種照片。
- 開檔時 `same` 的判斷：沒有路徑的檔案不可以拿去和分頁比（之前 `null >= 0` 成立，所以誤判成已經開啟）。拖進來的檔案一律經過 `queueOpen` 排隊，同時開會互相蓋掉狀態。
- 測試：`select-text.mjs`、`find-across.mjs`、`undo-room.mjs`、`compare-align.mjs`、`form-fit.mjs`、`open-damaged.mjs`（Chromium＋替身）。從真的郵件程式拖曳、真的 HEIC 照片沒有在 Windows 上實測。

### 3.9.81 貼上截圖、可調整的簽名、保留書籤與表單、塗黑後可搜尋（v4.39.0）
- **頁面範圍**：`pickedRange()` 是縮圖選好的頁面（只選一頁或全選時是空字串）。會問頁面的視窗都用它當預設值：`rangeField()`、`pickRange()`，以及轉存 Word 和頁碼浮水印。頁碼浮水印自動帶入的範圍不會存成下次的預設。
- **手寫簽名**：放在頁面上是 `Stamp` 註解，帶 `PDFE_Sign`。`fixSignatures(doc)` 在 `pruneUnused` 裡把它畫進頁面內容，所以存出去的檔案裡不是物件，程式裡的那份仍可調整。分割是直接寫檔，另外呼叫一次。放在圖層裡的簽名不處理。記住的簽名存在 `pdfeditor.sigs.v1`（最多 4 個），不會進設定匯出檔。
- **Ctrl+V**：`awaitPaste()` 等瀏覽器的 `paste` 事件，250 毫秒內沒有就照舊貼內部的。內部複製時 `markClip()` 會在系統剪貼簿放一行說明；貼上時那行還在，就表示沒有更新的內容，貼內部的。圖片走 `pastePicture`，文字走 `pasteWords`。
- **複製頁面帶欄位和書籤**：`pageTaker` 複製後由 `takeFields()` 把欄位登記到目的文件的 AcroForm，同名的加上 `_2`，字型資源一起帶過去；數位簽章欄位不帶。`take.marks(out, list, pages)` 給出這幾頁的書籤，用 `bmWrite` 寫入。存檔要帶 `updateFieldAppearances:false`，否則 pdf-lib 會用只有英文的字型重畫欄位。
- **塗黑後可搜尋**：`wordsOnPicture(i, canvas, boxes)` 在畫黑框之前取出要留下的字，`putWords` 用 OCR 的隱藏字型寫回去。**安全規則：**被框碰到的字一律拿掉，位置用頁面本身的文字指令（`pageGlyphs`）算，算不出來的那一段整段不要；畫面上看不到的字（被舊的黑框蓋住、白字、裁切範圍外）也不要，因為原本搜尋不到的內容不可以因此變得搜尋得到。改這段程式後要跑 `searchable-raster.mjs`。
- **文字檔編碼**：`textOf()`：BOM → 沒有 BOM 的 UTF-16（看 0 的位置）→ UTF-8 → 網頁宣告的 charset → Big5（常用字區佔八成以上）→ GB18030。
- **上次看的頁**：`pdfeditor.lastpage.v1`，以路徑為鍵，最多 200 份；清除最近開啟時一起清掉。
- **選字**：點三下是 `rowAround`；Shift 加點是 `longerTextSel`（拖曳仍是框選物件）。**連結**：`linkHover` 顯示提示，`handClick` 處理手形工具的點擊。
- 測試：`selected-pages`、`signature`、`text-import`、`paste-anything`、`reading`、`merge-keeps`、`searchable-raster`（Chromium＋替身，共用 `_files.mjs`）。Windows 的截圖貼上、從 Excel 貼上沒有實測。

### 3.9.82 複製表格、留言與回覆、全部標示、工具快速鍵、右鍵選單（v4.40.0）
- **複製表格**：`app/tables.mjs`（沒有相依，Node 可以直接測）。`rulesOf` 取頁面的格線，`gridsOf` 組成表格，`cellsOf` 把字放進格子，沒有格線時用欄位對齊判斷；`selectionText(C, lab, lo, hi)` 的 `hi` 不包含在內。剪貼簿放 Tab 分隔的文字。
- **留言與回覆**：留言就是註解本身的 `Contents`；回覆是 `Text` 註解，帶 `IRT` 和 `RT /R`，並設隱藏旗標，頁面上看不到，`getAllAnns` 才讀得到。刪除主註解時一起刪回覆。視窗共用 `openNotePopup`；視窗開著時不顯示滑鼠提示。
- **搜尋結果標示**：`markHits(kind)`，一次 `mutate()`，復原一次全部取消。位置由 `exactPiece` 從頁面的文字指令算；算不準的，塗黑時框會放寬。有還沒辨識的掃描頁時，標記塗黑前會先問。
- **掃描檔提示**：`unreadScans` 找出沒有文字的頁；搜尋列 `.fb-scan`、搜尋面板 `.fd-scan`、選取工具拖曳後的 `.scanask`（同一份文件按 ✕ 後不再出現）。
- **工具快速鍵**：`BIND_ACTIONS` 的 `t:<工具>`。輸入文字、視窗開著時不作用。使用者已把那個字母設給別的動作時，保留使用者的設定。`ACTION_MENUS` 的順序不能改。
- **右鍵選單**：空白處是 `showSpotMenu`（只有選取工具；其他工具照舊回到選取），分頁是 `showTabMenu`。「開啟所在資料夾」走 `file:show`，只接受允許清單裡的路徑。
- **部首字**：瀏覽器列印的 PDF 會把「大、文、人」存成長得一樣的部首字（U+2E80–2FD5）。`realChars()` 在搜尋、選字複製、轉存文字與 Word、註解清單換回一般的字；檔案裡的內容不改。
- **沒有字高的字型**：同類檔案的粗體是 Type 3 字型，pdf.js 給的 `descent` 是 `NaN`。`pageTextItems` 用 `Number.isFinite` 判斷，否則字框是空的，選不到也標不出來。
- **選頁視窗的頁碼框**：點在已選取的字上，瀏覽器要到 click 之後才取消選取，所以第一次點擊要用 `setTimeout` 再全選。
- 測試：`copy-table`、`tab-menu`、`file-facts`、`comments`、`scan-hints`、`find-mark`、`tool-keys`、`empty-menu`、`radical-chars`（Chromium＋替身，共用 `_files.mjs`）。貼到真正的 Excel、開啟所在資料夾沒有實測。

### 3.9.83 存檔失敗、關閉時儲存、自動換行、跨頁選字、拖曳縮圖、空白頁、放到其他頁（v4.41.0）
- **存檔失敗**：主程式 `writeSafely` 寫檔，失敗時 `whyNotSaved` 把錯誤碼換成中文原因（`saidWhy` 會保留錯誤碼，轉存 Word 要用）。另存新檔失敗時由主程式問要不要換位置再存。`preload.js` 的 `invoke()` 會去掉 Electron 加在錯誤前面的英文，新的橋接方法都要用它。
- **關閉程式**：主程式送 `win:close-ask`，頁面回 `win:close-seen`（2.5 秒內沒有回，或頁面正在忙，就改用系統的對話框 `askHere`），處理完送 `win:close-go`。頁面這邊是 `closeAsked` 和 `askUnsaved`。
- **視窗的保護**：有〔取消〕按鈕的視窗才有（`MODAL.guard`）。點外面走 `besideModal`，Esc 走 `leaveModal`。數字欄位不算「打過字」，因為很多視窗會自動帶入數字；要另外判斷有沒有改過時，傳 `edited` 給 `openModal`。
- **檔案有新的內容**：`openAlready` 比對檔案的時間和大小。有還沒儲存的修改時不會直接蓋掉。
- **自動換行**：編輯時用 CSS（`.tbed.wrap`），存檔時 `softWrap` 照編輯畫面一行一行拆開。自動換的行記在 `box.soft`、寬度記在 `box.wrap`，再打開時 `joinSoft` 接回同一段；`Contents` 和 `RC` 放的是接回的文字。瀏覽器量到的寬度會捨去到 1/64 px，可能比 `max-width` 小一點，所以 `softWrap` 判斷「還沒到邊緣」時要留 0.05 的誤差（v4.41.1 之前留 0.01，A4 頁面約三分之一的位置會漏掉換行）。
- **跨頁選字**：`TS = {v, parts:[{i, C, lo, hi}], a, b}`，一頁一個 part。`createTextMarks` 一次在好幾頁加標記，只算一步。
- **拖曳縮圖**：`startThumbDrag`，換順序和〔排列頁面〕共用 `reorderPages`。
- **搜尋**：`findIn` 先照原字找，再用 `skim` 去掉千分位逗號和中文旁邊的空格找一次。英文單字之間的空格仍然算數。取代數字時 `likeFound` 會照找到的寫法加或不加逗號。
- **空白頁**：`pageBlank` 和 `inkOn`。有文字、註解或任何線條就不算空白；掃描頁會忽略灰塵、紙邊陰影和打孔。不確定時一律當成不是空白。
- **放到其他頁**：`spreadObjects`，和貼上共用 `putObjects`。頁面大小不同時，保持和同一個邊角一樣的距離。
- 測試：`save-fails`、`modal-keep`、`reopen-changed`、`close-unsaved`、`textbox-wrap`、`select-pages`、`thumb-drag`、`find-loose`、`blank-pages`、`object-spread`（Chromium＋替身），`save-fails-main`、`close-unsaved-main`（真正的 `main.js`＋替身 Electron，共用 `_main.mjs`）。真正的 Windows 上，存檔失敗和關閉流程沒有實測；空白頁沒有用真的掃描機掃出來的檔案測過。

### 3.9.84 修改原文的間距與對齊、多選移動、拖曳插入、調整寬度、重開分頁、回到原處（v4.42.0）
- **修改原文的間距與對齊**：打開時記下每一行的行高、字和字之間的大空格與對齊（文字方塊的 `lh`、`gaps`、`align`）。對齊由 `sideOfText` 判斷：先看表格的格子（`tables.mjs` 的 `cellAt`），再看其他行和頁面左右的空白。判斷不出來就是靠左。內文的每一行右邊都切齊、第一行又縮排時，看起來很像靠右，所以先排除內文（v4.42.1）：同樣的左邊界有好幾行、兩行都超過 16 個字，或兩行左邊剛好差兩個字，都當成內文。改這裡時要跑 `edit-side-random.mjs`（隨機產生頁面，逐行檢查；可以給種子當參數）。
- **多選移動**：`nudgeGroup` 和單一物件共用 `NUDGE`，停下來才寫進文件，算一步。移動中的畫面是 `groupGhost`。
- **拖曳檔案**：視窗（`#mask`）開著時不接受。拖到 `#p-thumbs` 時由 `insertPdfsAt` 插入，位置用 `thumbGap` 算，和拖曳縮圖換順序共用。一次多張圖片用 `insertImages`，位置由 `picturePlaces` 排。
- **文字方塊的寬度**：左右把手（`e`、`w`）改 `box.width`，由 `setBoxWidth` 重新換行，`widthPreview` 是拖曳時的預覽。`box.width` 沒有值就是自動寬度。
- **Ctrl+A、Ctrl+F**：`selectAllObjects` 在物件和整頁文字之間切換；`wordsToFind` 取選取的字，`FIND.near` 讓選取的那一個成為目前的結果。
- **重新開啟分頁**：`CLOSED` 只放在記憶體，最多 10 個、共約 400 MB。沒有改過、有路徑的檔案重新從磁碟讀；有修改沒存或沒有路徑的，整份連同復原紀錄留著，用 `adoptDoc` 打開（和「移到新視窗」共用）。
- **回到剛才的位置**：每份文件一份 `d.nav`。會把畫面帶到別處的動作都要包在 `jump(種類, 動作)` 裡；連續的搜尋結果和縮圖只算一次。`back`、`forward`、`reopenTab` 是可以自訂的快速鍵，使用者已經把同一個按鍵給別的功能時會讓給使用者的設定（`late`）。
- **書籤名稱**：`pageTitle` 找標題：比內文大的字，或開頭是「第N章」「一、」「1.」「附件」的行。前後三頁同一個位置也有的行（公司名稱、頁首）不算。
- 測試：`edit-keeps-look`、`group-nudge`、`drop-places`、`textbox-width`、`find-select-all`、`reopen-back`、`bookmark-name`（Chromium＋替身）。從檔案總管拖檔案到縮圖上，沒有在真正的 Windows 上實測。

### 3.10 其他
- 工具列（v1.0.23）：同一類的動作用 `ACTION_MENUS`（輸出、加頁、旋轉、簽署）做成分段按鈕：按鈕本體執行上次用過的那一項（`LAST_ACT`，存 `pdfeditor.lastact.v1`），▾ 列出全部。顯示模式、頁面色彩、按鍵、軟體更新都在 `openSettings(tab)` 的設定視窗裡（`actions.themeMenu／keySettings／checkUpdate` 都導到對應的頁）；按鍵頁是 `keyEditor()`，修改後立即存檔。「只顯示圖示」存在 `pdfeditor.ribbon.v1`，加上 `#ribbon.icons-only`。工具列超出寬度時滾輪會左右捲動。新增工具列按鈕時，盡量放進現有的分段按鈕，不要讓工具列再變長。
- 檢視列（v1.0.25）：`#viewbar` 的項目不會被壓縮（`flex-shrink:0`）。`fitViewbar()`（ResizeObserver）在放不下時依序加上 `c1`～`c5`：拿掉「縮放」「檢視」小標籤、縮放按鈕只留圖示、檢視模式只留圖示（「封面單獨」→「封面」）、輔助工具與圖層只留圖示、縮小間距；還是放不下就用滾輪左右捲動（`wheelSideways`，和上方工具列共用）。按鈕文字包在 `<span class="vt">` 裡，新增按鈕時也要這樣包。
- 排列頁面（v1.0.25）：縮圖右鍵「展開所有頁面（拖曳排序）…」→ `openArrange()`。格狀顯示全部頁面，拖曳換位置（`ord[p]` = 新位置 p 上是原本第幾頁），標示「第 N 頁（原 M）」。套用時在 `mutate` 裡把所有頁從頁面樹移除再依新順序 `addPage` 回去，頁面物件編號不變，所以註解跟著走、畫面不閃，復原也正常。
- 工具：`setTool(t)`，搭配 `HINTS[t]`（上方提示列）。繪圖工具的設定在 `DRAW_TOOLS`、`STYLES`（存 localStorage）、`PRESETS`。新增工具時，這些都要補上，ribbon 也要加按鈕。
- 圖示：`ICONS` 物件（SVG path）。所有工具列按鈕都是彩色，滑鼠移上去會變黃色，這是使用者的明確要求。
- 顏色選擇一律用 `openColorPicker({anchor, value, none, title, onPick})`；對話框裡的按鈕用 `bindColorButton`。
- 字型（v1.0.26）：
  - `FONTCAT`／`loadFontCatalog()`：`queryLocalFonts()` 取得系統字型，每個家族挑一個代表字面，在背景一次讀一個字型檔（`fontkit.create(bytes)` 不帶名稱；.ttc 字型集再用 postscriptName、找不到就用家族名挑出那一個——帶名稱呼叫 `create` 只對字型集有效，一般 .ttf 會出錯），得到顯示名稱（每種語言先看 nameID 16 再看 nameID 1，`zh-TW` 優先）和是不是中文字型（「中文字體」四個字都有）。讀成功的結果快取在 `pdfeditor.fontcat.v1`，讀不了的不快取、下次再試；`queryLocalFonts` 失敗時，下次打開選單會再試。
  - 文字方塊的 run 可以有 `font`（CSS 家族名，空的就是預設）。預設字型堆疊是 `TB_FONT`，最前面是內建的 `PDFE Sans`（思源黑體），所以有沒有網路都一樣。編輯器裡的 span 用 `fontStack(f)`（指定字型後面接預設堆疊），這台電腦沒有那個字型時自動退回思源黑體，但字型名稱照樣保留。
  - 字型選單 `openFontMenu()`（`#fontMenu`）：搜尋框、預設／最近用過（`pdfeditor.fonts.recent.v1`，只列這台電腦有的）／中文字型／其他字型。名稱捲到看得到時才套用它自己的字型（一次套用幾百個字型很慢）。字型還在背景讀取時，打開的選單只更新「正在讀取字型…（N／M）」，清單不重畫（避免點到一半項目被換掉），讀完才重畫一次（滑鼠按著時延到放開）。
  - 重新打開舊的文字方塊時，預設的字型、粗體、斜體、底線不會套到方塊本身（只給新方塊），否則按 Esc 就會把舊方塊整個改掉。
  - 目錄 v3（`pdfeditor.fontcat.v3`，v1.0.52：授權照 `fontLicence` 讀、分析的字面就是要嵌入的那個（`chooseFace`）；舊版存的 v2 不採用、啟動時刪掉，所有字型重讀一次；讀回快取時也帶 `variable`／`weight`，v1.0.53）。v2 起多記 `embed`（OS/2 fsType：`ok`／`full`／`no`）、`vert`（`vhea`＋`vmtx`＋GSUB `vert`）、`bytes`，以及每個家族的所有字面 `faces`（`FONT_FACES` 存 `queryLocalFonts` 的原物件）。測試用 `registerTestFont` 把字型位元組當成已安裝字型（`TEST_FONTS`）。
  - 格式列與 `currentTBStyle` 讀游標旁邊那段文字的樣式（`caretStyleNode`）：游標在元素之間時（例如剛打開編輯器、游標在最後）取前一段文字。
- localStorage 的鍵：`pdfeditor.bindings.v1, colors.v1, export.v1, find.v1, fontcat.v3, fontid.v1, fonts.recent.v1, lastact.v1, seenversion.v1, lasttool.v1, pagecolor, people.v1, print.v1, ribbon.v1, stamp.v1, styles.v1, textbox.v1, theme, view.v1`。
- 測試用的鉤子：`window.__pdfapp = {S, setTool, renderForExport, renderRegion, setTheme, setPageColor, actions, scrollToPage, makeSample, pageChars, getAnns, TBE, sel, links, flatten, wordFonts, …}`，端對端測試會用到，不要刪。

---

## 4. 發布流程

1. 版本號（v4.5.0 起，使用者要求）：大型更新升第一碼（X.0.0）、新功能升第二碼（x.Y.0）、修正與小問題升第三碼（x.y.Z）。原本的 1.0.10～1.0.55 已重新編成 1.1.0～4.4.0（對照在 `app/index.html` 的 `OLD_VER`，版本表也註明原號碼）；這份文件和程式註解裡其他地方寫的 v1.0.xx 是舊號碼。號碼只能往上，自動更新只認比較大的版本。
1. 改 `package.json` 的 `version`（`npm version X.Y.Z --no-git-tag-version` 會一起改 `package-lock.json`），然後把這版的更新內容（繁體中文，寫給使用者看，標題 `## PDF 工作台 vX.Y.Z`）**加在 `app/CHANGELOG.md` 最上面**，`RELEASE_NOTES.md` 整份換成同一段。程式更新後會顯示 `app/CHANGELOG.md` 的內容；`npm run check` 會檢查最上面一段是不是這個版本、和 `RELEASE_NOTES.md` 是不是一樣，不一致就失敗。
2. 提交並推送到 **Forgejo** 的 `main`。Forgejo 的推送鏡像會同步到 GitHub，GitHub Actions 就會開始打包。只有 `package.json` 或 workflow 檔有變動時，才會觸發打包。
3. `release.yml` 的流程：
   1. 讀出版本號，查 Forgejo 上這個版本有沒有 `latest.yml`。有的話就跳過。
   2. 執行 `electron-builder --win --publish never`。
   3. 用 Forgejo API 先建立**草稿**版本，再依序上傳 `.exe`、`.blockmap`，最後上傳 `latest.yml`，全部傳完才正式發布。
   4. 版本說明寫成 UTF-8 檔案再上傳。在 Windows 上用命令列參數傳中文會變成亂碼。
4. 需要 GitHub secret **`FORGEJO_TOKEN`**（Forgejo 權杖，repository 讀寫權限），使用者已經設定好了。
5. `PUBLISH_GITHUB: 'false'`。GitHub Releases 只用來發布交接版本 v1.0.16，往後不要再發到 GitHub。
6. 推送後可以用 `gh run list -R Tsukiinuhibi/PDFEditor` 追蹤（需要 `gh auth login`），或直接看 Forgejo 的 Releases 頁面，大約 4 分鐘完成。

### 程式碼同步（Forgejo ⇄ GitHub）
- **Forgejo → GitHub**：在 Forgejo 儲存庫的「設定 → 鏡像設定 → 推送鏡像」，設定成推送到 `https://github.com/Tsukiinuhibi/PDFEditor.git`，並勾選「推送 commit 時同步」。這要用一個 GitHub 權杖：classic 權杖要有 `repo` 和 `workflow` 權限；fine-grained 權杖要有這個儲存庫的 Contents 與 Workflows 讀寫權限。沒有 `workflow` 權限的話，改到 `.github/workflows/` 的 commit 會同步失敗。
- **GitHub → Forgejo**：`.github/workflows/sync-forgejo.yml`。萬一有 commit 先進了 GitHub，會自動補推到 Forgejo。它不會覆蓋只存在於 Forgejo 的 commit；兩邊分歧時會直接報錯，交給人工合併。
- 推送鏡像是強制覆蓋的，所以**不要直接推送到 GitHub**；一律推送到 Forgejo。

### 自動更新怎麼運作
- `package.json` 的 `updateServer: {host, repo}` → `main.js` 的 `pointFeed()` 會先呼叫 Forgejo API `/releases/latest` 取得最新版本號，再把 electron-updater 的來源指到 `{host}/{repo}/releases/download/{tag}`（generic provider）。
- 啟動 4 秒後檢查一次，之後每 4 小時檢查一次。安裝檔沒有程式碼簽章。
- Forgejo 伺服器前面有 openresty。之前上傳曾經出現 413（檔案太大），使用者已經放寬上限。安裝檔約 134 MB。

---

## 5. 測試

```bash
npm run check                         # 語法檢查（main.js、preload.js、app/fontid.js、index.html 的 module script）＋版本記錄與 RELEASE_NOTES.md 一致
npm run test:e2e                      # 執行 tests/e2e/ 下全部腳本
node tests/e2e/run.mjs layers         # 只跑檔名包含 layers 的腳本
```

- 端對端腳本會用 `playwright-core` 實際啟動 Electron，在 `tests/e2e/fixtures/sample.pdf` 的副本上操作。設定檔放在暫存資料夾（環境變數 `PDFE_USER_DATA`），**不會動到使用者已安裝程式的設定**。
- 使用者要求測試時不要遮擋畫面或搶焦點。自 v4.37.4 起，`tests/e2e/_env.mjs` 會設定 `PDFE_TEST_BACKGROUND=1` 和獨立的 `PDFE_USER_DATA`，讓 Electron 測試視窗從建立時就隱藏，背景仍會繪製頁面。另寫測試或驗證打包版時也要同時設定這兩個環境變數。一般啟動照常顯示視窗。Linux 沒有螢幕時會自動改用 `xvfb-run`。
- Linux 沒有設定 `LANG` 時（C 語系），Chromium 認不得中文路徑：測試裡用 `setFiles` 選中文檔名的檔案會沒有反應。測試請用英文檔名，或用 `LANG=C.UTF-8` 執行（Windows 不受影響）。
- 腳本主要是**印出結果給人看**（例如註解清單、像素值），大部分不是自動斷言。`run.mjs` 只會標出當掉、逾時或印出錯誤的腳本。改完程式後，要看輸出內容合不合理。
- 寫測試常踩的坑：
  - 切換工具時上方提示列會出現，頁面會往下移，所以**要在切換工具之後才量頁面位置**。
  - 文件有未儲存的修改時，`app.close()` 會被「尚未儲存」對話框卡住，所以結束一律用 `app.evaluate(({app}) => app.exit(0))`。
  - 拖曳的處理函式要在 pointerdown 時**同步**註冊，不能先 `await` 再註冊；這個錯誤以前出現過。
- 每次發布前都要把全部測試跑一遍。使用者重視「發布前有測過」。

| 腳本 | 涵蓋內容 |
|---|---|
| textbox-basic / textbox-image-drop | 文字方塊、格式化、右鍵選單、拖入圖片 |
| textbox-font | 字型目錄（.ttc 的繁中名稱、中文／其他分組、快取）、只改反白的字、外觀用該字型、再次編輯保留、怪字型名稱、游標處換字型、預設字型、修改原文不記字型、字型選單（分組、搜尋、最近用過只列已安裝、Esc、缺字型提示、右鍵「字型…」）、600 個字型的開啟與搜尋速度、讀不到系統字型 |
| edit-page-text | 修改與刪除 PDF 原文、再次編輯 |
| whats-new | 版本記錄（讀取、排序、轉 HTML、跳脫、讀不到）；同一個使用者資料夾重開：新安裝不跳、從 1.0.26 更新列出之後每一版、知道了後不再跳、沒記錄但用過列兩版、全部版本記錄、裝回舊版不跳、別的視窗開著時等它關掉；設定的〔更新內容〕；`npm run check` 對版本記錄的檢查 |
| sticky-notes | 人員名單（新增、重複、空白、改預設、刪預設、至少一個、重開還在、壞掉的資料重建、名字含 `<>`）；新註解的作者＝預設；便利貼換作者（名單、其他名字、名單外的作者、復原）；刪除鈕；右鍵選單（選取與畫筆工具、編輯、開著的便利貼先存、刪除）；複製（系統剪貼簿、狀態列）；Ctrl+V 貼在滑鼠位置／頁角／目前頁；文字框裡 Ctrl+V 貼文字；選取後 Ctrl+C；貼到另一個檔案；最後複製的是頁面就貼頁面、〔貼上頁〕只貼頁面 |
| right-click | 選取工具右鍵空白處（沒有選單、取消選取）；每種工具右鍵空白處回到選取；文字方塊不再右鍵新增；打字中的文字方塊、新便利貼、畫筆、多邊形（3 點／1 點）、填色節點都先收好；文字辨識結果關閉；頁面之間的灰色處；縮圖仍有頁面選單；便利貼仍有便利貼選單；右鍵物件就選到它；右鍵選取工具列不變 |
| settings-file | 匯出（格式、版本、原樣的設定、不含字型快取與版本記錄、檔名、取消另存）；匯入（一般 JSON／壞檔／沒有可用項目都拒絕、只取可用項目、先確認、取消不變、匯入後重新載入並生效、檔案裡沒有的設定保留、版本記錄不動） |
| object-style | 其他軟體的物件沒有樣式列、文字方塊有自己的樣式列；選到矩形顯示它的顏色粗細；改粗細／顏色／填色／無填色／虛線／透明度、復原、工具預設不變、外框不跑、連改兩次、改完按 Delete；箭頭樣式、線條、多邊形、畫筆、節點填色、預設樣式；旋轉過的矩形改色角度不變；高亮文字、底線文字、區域螢光筆 |
| object-style-2 | 文字方塊（顯示的值、字級變大左上角不動、顏色、粗體開關與連按兩下、方塊背景、框線、字型、復原、工具預設不變、大小不一的兩段改顏色）；戳記（存設定、改顏色時間不變、透明度 50→70→100% 只包一層、更換戳記中心不動且工具戳記不變、旋轉後改色與換戳記角度不變、舊版戳記沒有顏色）；圖片（更換圖片在原框內置中不變形、透明度保留）；區塊填色（顏色、透明度、換色保留透明度，看畫面像素）；頁面在物件畫好後才旋轉：戳記換色、更換戳記、橢圓填色換色、更換圖片都保持原本的方向與大小 |
| image-edit | 擷取圖片：裁切過的圖紅框是看得到的部分、內嵌圖片與表單裡的圖也找得到、內容相同的副本算同一張；刪除（工具列的鈕、只這一張／全部、共用資源與多段內容的頁面、疊在一起的圖、共用表單只刪這一處、副本算多處、整頁圖先確認並刪掉看不見的文字與縮圖、復原、內嵌圖片）；更換（視窗、保持比例置中、/Rotate 頁面上新圖是正的、斜放的角度保留、填滿與全部 N 處、表單裡的圖按〔↻〕、裁切過的圖放進看得到的部分） |
| save-clean | 另存時清掉用不到的資料：沒修改也完整（頁數、書籤、表單欄位、圖層、便利貼、圖片）、原檔裡沒用到的資料不見、刪掉的便利貼文字不在檔案裡、刪掉的圖片不在檔案裡、已數位簽署的文件原封不動 |
| align | 多選與對齊：拖曳選取框（隱藏的物件不選）、Shift＋點加入移出、Esc、拖其中一個全部移動、復原、Delete 全部刪除、換工具清除、Shift 按在旋轉把手上仍轉 15°；靠左（最左不動）、水平置中、靠下、對齊到頁面、水平平均分配、旋轉過的戳記以外框對齊且角度不變、線條＋文字方塊＋矩形靠上 |
| stacking | 上下層級：彈出視窗放在別處（全放在最後或最前）的便利貼旁邊上下移一層只移一格、同時按兩次只算一次；選取列的四個鈕（重疊處的顏色跟著變、連結位置不動、選取保留、一次復原）、Ctrl+] ／ Ctrl+[ ／加 Shift、到頂只提示不產生復原步驟、打字時不作用、便利貼的彈出視窗跟著走、橡皮擦後留在原位；圖層面板依頁列出（最上面的先）、選到的反白、右鍵移到最下層、拖曳到最上面、拖到別頁不動、收合後保持收合、有圖層時只在自己的圖層裡移動與拖到別的圖層、鎖定圖層不能拖、換色重填留在原位與原圖層 |
| print | 列印：Ctrl+P、印表機清單（系統預設在最前）、5 頁各一色的文件（第 5 頁是 /Rotate 90）；範圍「1 - 3」「8 -」「-」；印表機失敗、沒有印表機、讀不到清單、超過 100 張先確認、沒用過的印表機保留畫面設定；共用的範圍讀法（全形、倒過來、字母）、自訂範圍與錯誤、奇數頁、反向、橫向頁轉 90°、不列印的註解與隱藏圖層不印、只有文件、黑白；送出的選項與印出的 PDF（張數、A4）、關閉與提示、依印表機記住設定、準備時取消、〔印表機內容…〕；多頁合一 4／2（順序、橫向紙）與框線；手冊（補空白頁、左翻右翻、只印正面背面、短邊雙面、842×595）；海報（2×2、自動方向 8 張、重疊、標籤、裁切記號、100%） |
| find | 尋找與取代：Ctrl+F、hello 4 筆（大小寫、全形）與標示、Enter／Shift+Enter 換筆並捲動、區分大小寫／全形＝半形／全字相符的筆數、換分頁重找、Esc；「搜尋」分頁依頁列出並點選；掃描頁用文字辨識（標「辨識」、關掉再開用記住的）；取代一筆（只改那一行、一個復原步驟、到下一筆）、全部取代（3 處、提示、一個復原步驟、worldwide 不動）、本程式的文字區塊再取代（不重複）、同一行兩處、取代成空白、掃描頁的不取代並提示；畫面外的頁取代後仍是藍色粗體、本程式的區塊兩行一樣都換對、取代的字含要找的字仍往下走、看不見的文字層只找不換、換文件時舊結果立刻清掉、文字方塊打字中 Ctrl+F 不搶 |
| pdf-decrypt | （只用 Node）解密：RC4 40／128、V4 RC4、AES-128（物件串流、metadata 不加密）、AES-256、快速網頁檢視（AES-128／256＋物件串流）的文字、中文標題、便利貼、欄位值、附件、metadata 都和原本一樣；`/Length` 是另一個物件、資料以 CR 結尾（AES、RC4）的 300 頁每頁都完整；有簽章的 `/Contents` 沒動；簽章欄位在物件串流裡、`/FT` 在上層欄位、欄位直接寫在 `/Fields`、`/FT` 是參照、沒有 `/FT`、真正簽章加上 UR3 都認得出來，只有 `/Perms /UR3` 不算簽章；null 與 DataView；100 頁小於 5 秒；3000 頁 1.8 萬個物件最久卡不到 120 ms；需要密碼、沒加密、別的加密方式、不是 PDF；載入的檔案都有被打包 |
| encrypted-open | 「限制編輯」檔開啟：提示、畫面跟原檔一樣、畫矩形、復原、另存（新檔沒加密、原檔沒變）、RC4 40 與 AES-256（畫面也比對）；一般 PDF 裡剛好有 "/Encrypt" 字樣時，修改失敗的提示不會說「有加密保護」；有簽章的不解密、修改時說明且不留復原步驟；需要密碼；不解密時修改失敗也不留狀態；PDF 包的提示、附件〔開啟〕；解密結果跟原檔讀起來不一樣時不使用 |
| signed-edit | 開啟別人簽過的 PDF：第一次修改後提示會讓簽章失效、之後（包括復原後）不再提示、每個分頁各自提示、修改失敗不算；只有 UR3 的不提示；有簽章的加密檔只說有加密保護；處理中按 Ctrl+W／Ctrl+Tab、切換分頁都沒有作用，送來開啟的檔案等修改完成才開、修改留在原分頁；在程式內簽署別人簽過的檔先問「再次簽署」；`/FT` 在上層欄位的簽章檔另存時原樣保留 |
| insert-pdf | 插入其他 PDF：一般 PDF、PDF 包（封面＋兩個 PDF＋文字檔：分段、預設勾選、依頁碼順序從各自的來源插入）、附有 PDF 的一般檔、XFA 警告、AES／RC4／AES-256 加密來源的文字、需要密碼、PDF 包裡的加密 PDF、壞掉的 .pdf 與需要密碼的 PDF；PDF 包的所有來源只用一個 pdf.js worker |
| open-url | 從網址開啟：Ctrl+Shift+O 與剪貼簿、a.pdf 新分頁與頁數、轉址＋中文檔名、沒有副檔名、HTML／404／ftp:// 的提示、慢的下載取消與關視窗停止；拖進連結開啟、拖進網頁連結提示 |
| open-office | 開啟 PowerPoint／Excel 檔（假的 word:open）：沒有程式的訊息、分頁、原檔不動、同檔切換、直接儲存的原因、轉換中與取消、密碼、來自網路、郵件附件 |
| searchable-pdf | 可搜尋 PDF：選單與視窗、一步復原、文字位置與整行、略過有字／空白頁、轉向與歪斜頁、直書、pdftotext 讀得到、不重複加字、重新辨識與頁首頁尾、停止、批次 |
| ann-list | 註解清單：頁碼順序、標示的字、顏色、回覆、作者／類型／搜尋／時間排序、點選跳頁選取、刪除後更新、匯出 txt／csv（BOM、只匯出篩選的）／摘要 PDF（沒有缺字）|
| deskew | 扶正掃描頁：歪斜與黑邊的量測、只處理掃描頁、圖片不變、黑邊變白、裁而不轉、轉向的頁面、再做一次、停止、目前這頁、批次 |
| favorites | 我的最愛、常用文件：歡迎畫面三區、☆／★、次數排序且不含我的最愛、開啟選單、分頁右鍵、加入檔案、改名／排序／Esc／空白名稱、找不到變灰與重新找檔案／移除、匯出設定只帶我的最愛、清除紀錄（Chromium＋替身，不用 Electron）|
| textbox-reedit-veil | 重新編輯文字方塊時遮住舊樣子的是底下的頁面（不是白色）：色塊上的白字方塊照樣看得到（Chromium＋替身）|
| ocr-foreign | 文字辨識：中文被讀成英文、數字或符號的行用中文重讀換掉（判斷、整行換或只換讀錯的字、行尾雜點；括號姓名電話、中文夾 Email）；英文／寬字母／Email／黑體地址讀出來和以前一樣、不用中文重讀（Chromium＋替身）|
| ocr-vertical | 直書文字辨識：三欄段落、阿拉伯數字地址、短的姓名（自動判斷 → 接起來標直書；指定直書全對；指定橫書照讀）（Chromium＋替身）|
| compress-slim | 壓縮另存（輕量化）：另存新檔 ▾ 有、先顯示大小、取消不存、記住選擇、移除縮圖與 PieceInfo、壓縮沒壓過的 stream、圖片不動、文字相同、螢幕瀏覽縮成 JPEG（Chromium＋替身）|
| compress-target | 壓到指定大小以下：本來就夠小 → 提示不壓；3 MB → 最好的畫質；0.8 MB → 貼近上限（85～100%）、顯示用了幾 %；記住大小；壓不到 → 改用每頁一張圖、仍要另存（Chromium＋替身）|
| keep-password | 有密碼的 PDF 存檔保留開啟密碼：問一次、另存／直接儲存／壓縮都加密、不要密碼、權限密碼開的只能不要密碼、密碼不進 localStorage（Chromium＋替身＋真的 pdfcrypt.js）|
| ui-polish | 浮水印選圖按鈕與檔名、文字欄寬度；頁面區沒有焦點框；選單分組、不重複、上次用的功能不變；朗讀在輔助工具（Chromium＋替身）|
| ui-narrow | 600～1366 寬度工具列與檢視列不超出、更多 ▾ 的各項有作用；欄位沒有系統樣式；搜尋面板輸入與 Ctrl+F 同步；按鈕高度；圖層按鈕只有一個（Chromium＋替身）|
| ui-details | 選單在提示上面、▾ 選單的鍵盤操作、每個視窗打開時焦點在裡面且 Tab 不離開、選檔按鈕、分割預設值、小視窗的轉存成圖片、沒有舊紅色（Chromium＋替身）|
| ui-readable | 亮色與深色的文字對比、錯誤提示與主要按鈕、設定視窗切換時位置不變、多分頁時「＋」點得到、一次開多檔只有一則提示（Chromium＋替身）|
| ui-editing | 原文與文字方塊點開沒改就離開時文件不變、Ctrl+A 與 Ctrl／Shift 多選、縮圖與頁面的焦點、符合頁面時頁面不動、提示不擋按鈕、小視窗的列印、證件影本比例、文字檔換行（Chromium＋替身）|
| page-leftovers | 刪頁、剪下、擷取、分割、插入、貼上、合併：檔案裡找不到刪掉或沒選的頁面（文字、註解、欄位、替代文字、共用清單裡的圖片）；書籤與連結一起移除並可復原；舊版留下的內容另存時清掉（Chromium）|
| replace-keep-font | 取代只換找到的字：字型、顏色、位置、字距、旋轉、直書、斜體、外框加粗；原字型沒有的字才換字型（Chromium）|
| no-change | 修改連結、文件屬性沒改就確定不算修改；只改外觀時目的地不變（Chromium）|
| select-text | 在文字上拖曳選字：中英文、跨行、分欄、直書、旋轉頁、點兩下、複製、高亮；從空白處或 Shift 照舊框選物件（Chromium）|
| find-across | 搜尋斷在行尾的詞：中文、英文、連字號、直書、三行；表格上下格、段落之間不會誤抓；取代不會只換一半（Chromium）|
| undo-room | 大檔案的復原紀錄共用相同內容，每一步復原與重做逐位元組相同（Chromium）|
| compare-align | 比對前先對齊：多一頁、少一頁、移動、整頁換掉、掃描檔（Chromium）|
| form-fit | 表單欄位中文換行、縮小、放不下的提醒，存的值與字級不變（Chromium）|
| open-damaged | 沒有路徑的檔案能開；損壞檔案詢問修復；空檔、網頁、非 PDF 的說明；HEIC 的說明（Chromium）|
| selected-pages | 選好的縮圖會帶入各個視窗的頁面範圍，只處理那幾頁（Chromium）|
| signature | 手寫簽名：移動、縮放、刪除、記住；存出的檔案裡固定在頁面上（Chromium）|
| text-import | 文字檔編碼判斷（UTF-8、Big5、UTF-16、GB18030）；開始畫面拖入照片、文字檔、其他檔案（Chromium）|
| paste-anything | Ctrl+V 貼上截圖、文字、頁面、物件，貼最近複製的那個（Chromium）|
| reading | 點三下、Shift+點、連結提示與跳頁、回到上次看的頁（Chromium）|
| merge-keeps | 合併、貼上、擷取、分割保留書籤與表單欄位，不夾帶別頁的欄位（Chromium）|
| searchable-raster | 塗黑、灰階、平面化後的文字層：塗黑的、看不見的、裁切掉的字都沒有留下（Chromium）|
| copy-table | 選取表格複製成每格分開的文字；有格線、沒有格線、合併儲存格、一格多行（Chromium）|
| comments | 高亮、圖形的留言，回覆，一次刪除多個註解（Chromium）|
| find-mark | 搜尋結果全部高亮、底線、刪除線、標記塗黑：位置正確，一次復原（Chromium）|
| scan-hints | 掃描檔搜尋與選字的說明和辨識按鈕（Chromium）|
| tool-keys | 工具快速鍵：預設、自訂、取消、輸入文字時不作用（Chromium）|
| empty-menu | 頁面空白處的右鍵選單（Chromium）|
| tab-menu | 分頁右鍵選單、視窗變窄時目前分頁看得到（Chromium）|
| file-facts | 檔案資訊顯示的內容（Chromium）|
| radical-chars | 瀏覽器列印的 PDF：部首字與沒有字高的字型可以搜尋、選取、取代、轉存（Chromium）|
| save-fails | 另存新檔失敗：說明原因、換位置再存、文件保持沒有儲存的狀態（Chromium）|
| save-fails-main | 主程式寫檔失敗：原因、原本的檔案不變（替身 Electron）|
| modal-keep | 點視窗外面內容還在、Esc 先問、沒有填過的視窗照舊關閉（Chromium）|
| reopen-changed | 檔案在外面改過再打開：載入新的、留著目前的、有修改時不蓋掉（Chromium）|
| close-unsaved | 關閉程式時列出沒有儲存的檔案並儲存（Chromium）|
| close-unsaved-main | 關閉流程的主程式部分：頁面沒有回應時改用系統對話框（替身 Electron）|
| textbox-wrap | 文字方塊與修改原文的自動換行，再打開接回同一段（Chromium）|
| select-pages | 跨頁選取、複製、標記，一次復原（Chromium）|
| thumb-drag | 拖曳縮圖換順序：單頁、多頁、取消、捲動（Chromium）|
| find-loose | 搜尋與取代忽略千分位逗號、中文之間的空格（Chromium）|
| blank-pages | 選取空白頁：一般頁與掃描頁（Chromium）|
| object-spread | 物件放到其他頁的同一個位置，一次復原（Chromium）|
| edit-keeps-look | 修改原文後的間距、行距、縮排、靠右與置中（Chromium）|
| group-nudge | 多選物件用方向鍵一起移動，一次復原（Chromium）|
| drop-places | 視窗開著時拖檔案、PDF 拖到縮圖上、一次多張圖片（Chromium）|
| textbox-width | 文字方塊左右把手調整寬度並重新換行（Chromium）|
| find-select-all | Ctrl+F 帶入選取的字、Ctrl+A 選整頁文字（Chromium）|
| reopen-back | 重新開啟關閉的分頁、回到剛才的位置（Chromium）|
| bookmark-name | 新增書籤時自動帶入名稱（Chromium）|
| word-layout | 轉存 Word 保留原本版面：每行一個文字方塊、表格每格分開、樣式與顏色、斜放的字留在背景、頁面大小；LibreOffice 排版後每個字在 3 pt 內、像素相近；記住選擇、一般段落照舊 |
| office-main | word.js 的 officeToPdf：種類、PowerPoint 與 Excel 腳本、副本、有密碼的 zip 格式直接說（權限保護檔、改名的舊檔不算）、程式忙碌的訊息、取消與逾時關掉對的程式（有視窗的不關）|
| ocr | 文字辨識：PDF 文字一字不差、剪貼簿內容、乾淨掃描（橫書、直書）與低品質掃描的辨識率、強制影像辨識、Esc 關閉 |
| ocr-clear | 文字辨識讀清楚但不好讀的圖：大標題、海報、粗體商標字、有色底的一行、寬框、有格線的表格、深底白字、兩欄、小字；不多出亂碼 |
| font-identify-engine | 字型辨識引擎（不連網）：空白字型與缺字判斷（含 Type 1 字型）、取字（信心度、標點、`ilI1|`、只留一次、偏好字母、太小、白紙、鄰字筆畫、鬆的字框、直書粗略字框）、比對排名（DejaVu Serif、Liberation Sans 粗體、文泉驛正黑與等寬版合併、內建思源黑體、超大字、沒有字型有這些字、stop）、本機與 Google 同字形合併、750 個候選的時間與畫面不卡、Google 載入（分批、`text=`、粗體字重、快取、錯名逐一重試、沒網路、逾時）、Google 清單 |
| font-identify | 「字型」頁（假的 Google 來源）：各種掃描（英文、粗體、中文、內建思源黑體、中英混排分組、直書、不是字）、Google 字型排第一與〔下載〕、關掉 Google、連不上 Google、比對中換框、長名稱不擋來源標籤；PDF 記錄的字型（已內嵌 DejaVu Serif、Big5 名稱、Helvetica 用同款代替、Google 名稱、沒有名稱、隱形文字層）、〔用字形比對找相似字型〕；〔套用〕、〔下載〕開的網址、字型選單「字型辨識結果」 |
| viewbar-narrow | 1500／1100／900 px 的檢視列沒有按鈕被壓扁或重疊、窄時只留圖示、900 px 不出現捲軸、只剩圖示的按鈕可用、更窄時滾輪捲動 |
| arrange-pages | 24 頁的格狀排列（多排）、拖曳後的「第 N 頁（原 M）」、跨排拖曳、還原原本順序、取消不改文件、套用後頁面順序與註解跟著頁面、縮圖重新編號、復原、停在頁面上的大圖預覽 |
| toolbar-settings | 工具列各區寬度、旋轉 ▾（記住上次）、加頁 ▾／簽署 ▾ 選單、小的復原／重做、設定視窗四頁（主題、頁面色彩、只顯示圖示、按鍵立即儲存、軟體更新）、狀態列版本號開啟更新頁、窄視窗用滾輪捲動工具列 |
| rotated-text | 轉 90°／180°、直書、假直書、旋轉頁面上的文字，原位編輯後方向不變、pdftotext 讀得到；編輯器與頁面上字的位置一致（`_rotated_fixture.mjs` 產生測試檔） |
| edit-page-text-fonts | 字型目錄 v2（授權、直書資料、大小、字面）、測試字型、.ttc／粗體字面／CFF 嵌入、奇數長度字形修正、修改原文用 DejaVu Serif（文字讀得到、粗體字面、字形完整、寬度一致、再次編輯、字型不累積、復原）、假粗體、一個區塊多種字型各嵌一次、刪掉的字型不嵌入、讀不到的字型、壞子集改整個嵌入、灰掉的字型與原因、整個嵌入提醒、缺字提醒（回去修改／改用思源黑體）、自動對應原文字型、直書系統字型（位置與 W2） |
| edit-page-text-real | 修改後是頁面文字（pdftotext 讀得到）、嵌入的字型子集每個字形都完整、編輯器與頁面寬度一致、帶格式再次編輯、粗體紅字、emoji 退回圖片、復原、框選跨區塊合併 |
| select-move / rotate-arrow | 選取、移動、旋轉、端點 |
| rotate-box | 矩形與圖片旋轉、沿旋轉後的方向調整大小、移動、填色、復原、旋轉頁面後角度不變 |
| fill-nodes | 填色（節點模式） |
| notes / multi-tab | 便利貼、多分頁 |
| layers / layers-drag-undo | 圖層所有操作、拖曳、復原 |
| layers-nested | 巢狀圖層：樹狀顯示、群組／父圖層顯示隱藏、拖進拖出群組、▲ 移出群組、在群組裡新增、改群組名稱、刪除父圖層、解散群組，每一步都檢查寫回的 /Order |
| no-flicker | 逐格檢查畫面，確認沒有空白頁或遮罩閃爍 |
| page-add-delete-flicker | 貼上、剪下、旋轉頁面與復原時逐格檢查畫面不空白，且每頁的畫面屬於正確的頁 |
| export-images | 轉存圖片包含新增的物件 |
| export-multi | 開兩個檔案時一起轉存圖片：檔案清單、各自選頁、各自的檔名、輸出大小、子資料夾每個檔案一個 |
| save-as-only | 原檔不被覆蓋、選到原檔會被擋下 |
| save-over | 直接儲存：先問、原檔備份、被其他程式改過先提醒、設定 Ctrl+S、沒有原檔或從 Word 來的改另存、有密碼的提醒 |

---

## 6. 版本歷程（重點）

| 版本 | 內容 |
|---|---|
| ≤1.0.9 | 閱讀與編輯基礎、分頁、加頁減頁、插入 PDF、轉存圖片、簽章、便利貼、圖形、戳記、畫筆、選取移動、顯示模式、自訂按鍵、中鍵自動捲動 |
| 1.1.0（原 1.0.10）| 插入圖片；文字方塊改成點一下直接輸入，反白文字即可改格式 |
| 1.2.0（原 1.0.11）| 填色（點選區塊、矩形、套索、節點）；色環顏色選擇器、滴管、我的最愛、常用顏色 |
| 1.3.0（原 1.0.12）| 圖層系統 |
| 2.0.0（原 1.0.13）| 修改 PDF 原文；箭頭與線條旋轉、端點拖曳；一律另存新檔 |
| 2.0.1（原 1.0.14）| 修改時不閃爍 |
| 2.0.2（原 1.0.15）| 轉存圖片與擷取圖片會包含新增的物件 |
| 2.0.3（原 1.0.16）| 更新來源改為 Forgejo（交接版本） |
| 2.0.4（原 1.0.17）| 新增、刪除、旋轉頁面時不閃爍 |
| 2.1.0（原 1.0.18）| 矩形、橢圓、雲形、戳記、圖片可以旋轉 |
| 2.2.0（原 1.0.19）| 巢狀圖層：保留並顯示群組與子圖層，整組顯示／隱藏、鎖定，拖曳進出群組 |
| 2.3.0（原 1.0.20）| 修改原文時寫成真正的文字（內嵌 Noto Sans TC 子集），其他軟體可搜尋、複製 |
| 2.4.0（原 1.0.21）| 直書、轉向（90°／180°／270°）、旋轉頁面上的文字都能修改；逐字排成一欄的假直書也能辨識；新圖示（塗鴉鴨子＋手寫 PDF，`build/icon.png` 1024 px 透明背景） |
| 3.0.0（原 1.0.22）| 文字辨識工具（框選 → PDF 文字直接取出，掃描／圖片用離線 OCR → 可修改後複製）；工具列與歡迎畫面的標誌換成新圖示（`app/img/logo.png`） |
| 3.1.0（原 1.0.23）| 工具列精簡：顯示模式／按鍵設定／檢查更新合併成「設定」視窗；加頁 ▾、旋轉 ▾、簽署 ▾；復原／重做改小按鈕；「只顯示圖示」選項；滾輪左右捲動工具列 |
| 3.1.1（原 1.0.24）| 文字辨識加強：原圖與去雜點（3×3 中值濾波）各辨識一次，取信心度高的；雜點多的掃描從 46% 提升到 97% |
| 3.2.0（原 1.0.25）| 檢視列在窄視窗不再擠成一團（逐步只留圖示，最後才捲動）；縮圖右鍵「展開所有頁面（拖曳排序）」 |
| 3.3.0（原 1.0.26）| 文字方塊選字型：讀取系統字型（中文名稱、分組、搜尋、最近用過）；文字方塊預設改用內建思源黑體 |
| 3.4.0（原 1.0.27）| 修改原文也能選系統字型（子集嵌入、粗體字面或假粗體、直書）；授權禁止嵌入的灰掉、整個嵌入先提醒、缺字先提醒；原文字型已安裝就自動用它 |
| 3.5.0（原 1.0.28）| 字型辨識：文字辨識視窗多「字型」頁，PDF 文字列出檔案記錄的字型（100%），掃描檔逐字比對本機字型、內建思源黑體與 Google Fonts，列相似度 %；〔套用〕設為文字方塊預設字型、字型選單多「字型辨識結果」，〔下載〕開 Google Fonts 字型頁 |
| 3.6.0（原 1.0.29）| 更新後第一次開啟顯示「已更新到 vX.Y.Z」與這幾版的更新內容（`app/CHANGELOG.md`，〔全部版本記錄〕）；設定 → 軟體更新〔更新內容〕；下載好的新版在重新啟動前顯示發佈頁的內容；`npm run check` 檢查版本記錄與 `RELEASE_NOTES.md` 一致 |
| 3.7.0（原 1.0.30）| 便利貼：設定 → 人員（人員名單，預設名字＝所有新註解的作者）；便利貼標題點名字換作者（名單或其他名字）；明顯的刪除鈕；右鍵便利貼〔編輯〕〔複製〕〔刪除〕（任何工具）；複製後 Ctrl+V 貼在滑鼠位置（可跨檔案）；選到便利貼時 Ctrl+C／Ctrl+X；點縮圖取消頁面上的選取 |
| 3.8.0（原 1.0.31）| 右鍵回到選取：文件上不再有頁面選單（改在縮圖右鍵）；空白處右鍵在任何工具下回到選取（先存好文字方塊、便利貼、筆跡，完成多邊形／填色節點）；右鍵物件就選到它；文字方塊工具右鍵不再新增；手形只用左鍵拖曳 |
| 3.9.0（原 1.0.32）| 設定檔：設定 → 設定檔〔匯出設定…〕存成 `.json`（所有 `pdfeditor.` 設定，字型快取與版本記錄除外）、〔匯入設定…〕確認後寫回並重新載入；有未另存的修改時先擋下；匯出不會蓋掉開著的 PDF |
| 3.10.0（原 1.0.33）| 選到本程式畫的圖形類物件時，上方工具列顯示它的樣式（`#hint.objbar`），改了就套用到它（`restyleAnnot` → `regenAP`，一次復原）；圖形改粗時保留原本畫的形狀；文字標記、區域螢光筆（新畫的）也能改；文字方塊、戳記、圖片留到下一版 |
| 3.11.0（原 1.0.34）| 選到文字方塊（字型、字級、顏色、底色、粗斜底線、方塊背景、框線套用到整個方塊並重新排版）、戳記（換色、透明度、〔更換戳記…〕）、圖片（〔更換圖片…〕、透明度）、點選區塊的填色（換色、透明度）時，工具列也換成它的設定（見 3.9.7）；頁面之後才旋轉的物件重畫時維持原本方向；自訂戳記帶入上次的內容 |
| 3.12.0（原 1.0.35）| 擷取圖片：點選紅框的圖片可〔刪除圖片〕〔更換圖片…〕（只這一張或全部 N 處；整頁先確認，看不見的辨識文字一起刪；更換可保持比例或填滿、〔↺〕〔↻〕轉向，新圖在畫面上是正的）；紅框只框看得到的部分；每次另存先清掉用不到的資料（加密、已簽署、有讀不懂物件的檔案照原樣存）（見 3.9.8） |
| 3.13.0（原 1.0.36）| 多選與對齊：選取工具拖曳選取框或 Shift＋點多選（同一頁、能移動的物件）；選了 2 個以上可靠左／水平置中／靠右／靠上／垂直置中／靠下（對齊選取範圍或頁面）、3 個以上平均分配；拖曳一起移動、Delete 一起刪除（見 3.9.9） |
| 3.14.0（原 1.0.37）| 物件的上下層級：每頁的物件依 `/Annots` 的順序前後疊放；選取列四個鈕、Ctrl+] ／ Ctrl+[（加 Shift 到最上／最下）、圖層面板依頁列出（最上面的先、預設展開、選到的反白、拖曳調整、右鍵）；換色重填與橡皮擦後留在原位與原圖層（見 3.9.10） |
| 3.15.0（原 1.0.38）| 列印：Ctrl+P／輸出 ▾ 列印；預覽每一面；印表機、份數、頁面（範圍、奇偶、反向）、紙張、方向、縮放、邊界、雙面、彩色／黑白、內容、品質；多頁合一、手冊、海報；依印表機記住設定；〔印表機內容…〕轉到系統列印視窗（見 3.9.11） |
| 3.16.0（原 1.0.39）| 尋找與取代：Ctrl+F 尋找列（區分大小寫、全字相符、全形＝半形、標示全部、上下筆）、「搜尋」分頁、掃描頁用文字辨識找；取代與全部取代用修改原文的方式重寫整行（本程式的文字區塊整塊重寫），一個復原步驟（見 3.9.12） |
| 3.17.0（原 1.0.40）| 從網址開啟：開啟 ▾ 從網址開啟（Ctrl+Shift+O，剪貼簿的網址先填好）、拖進瀏覽器的連結；主程式下載（轉址、500 MB、60 秒、檢查 %PDF）、進度與取消，新分頁（見 3.9.13） |
| 3.18.0（原 1.0.41）| 連結工具：插入 ▾ 連結，拖曳框建立連到網址、本文件頁面、電子郵件的連結（標準 /Link），細藍框畫成 /AP、不印；連結工具時顯示並可修改、刪除；任何工具下 Ctrl＋點開啟（見 3.9.14）|
| 3.19.0（原 1.0.42）| 轉存 Word：輸出 ▾ 轉存 Word；有 Word 時用 Word 本身轉換（PowerShell＋COM，背景執行），沒有就用內建轉換（文字段落、字級粗斜體、圖片、掃描頁文字辨識）；文字方塊用 PDFE_RT 的文字；Word 轉換還要在 Windows 實機確認（見 3.9.15）|
| 4.0.0（原 1.0.43）| Claude 增益集：設定 → Claude 開本機連線（127.0.0.1、金鑰、拒絕網頁）、存出 .mcpb（manifest 0.3、MCP stdio 伺服器、14 個工具）；工具都走 mutate；真正的 Claude 桌面版安裝還要在使用者電腦確認（見 3.9.16）|
| 4.1.0（原 1.0.44）| 插入其他 PDF：PDF 包與附件裡的 PDF 分段列出、XFA 動態表單的說明、「限制編輯」加密檔先解密（`pdfcrypt.js`）；「限制編輯」的檔案開啟後可以修改；修改失敗不留復原步驟；附件〔開啟〕（見 3.9.17）|
| 4.1.1（原 1.0.45）| v1.0.44 留下的小問題：簽章判斷（`isSigned`）不把 Reader 擴充功能的 UR3／UR 算成簽章（這種加密表單也能解除限制編輯），各種簽章欄位寫法都認得出來；修改失敗的「有加密保護」改看 pdf.js 的 EncryptFilterName；失敗後重畫頁面；主程式不再複製三份檔案（見 3.9.17）|
| 4.2.0（原 1.0.46）| 開啟別人簽過的 PDF：第一次修改後提示會讓簽章失效（`signedDoc`、分頁的 `sigChecked`）；還是加密的文件修改時立刻說明；處理中（`#busy`）不處理快捷鍵（見 3.9.18）|
| 4.2.1（原 1.0.47）| v1.0.42、v1.0.43 留下的小問題：Claude 只復原自己的修改、「Claude：」提示、文字方塊換行、重新載入時等著的呼叫立刻回覆、batch 與工具的 annotations、claude.json 600；轉存 Word 轉換中 Esc 不關視窗、取消中、晚到的取消、.docx 被鎖、只轉部分頁面時整理副本（`trimCopy`）、沒有外觀的註解數、放掉辨識程式、清掉舊的暫存資料夾（見 3.9.15、3.9.16）|
| 4.2.2（原 1.0.48）| v1.0.40、v1.0.41、v1.0.47 留下的小問題：從網址開啟的檔名（%XX、RFC 2047；讀不出來的或只有 .pdf 用網址名稱）、中文錯誤訊息、Esc 後馬上再開、剪貼簿只交網址、跟內建重複的自訂快捷鍵；連結 Ctrl＋點網址先問、直接寫在 /Annots 的連結可改可刪、別的程式的框「維持原樣」、從連結裡拖曳畫新連結、修改後的 Ctrl＋點、按住 Ctrl 時點擊仍被攔下（見 3.9.13、3.9.14）|
| 4.2.3（原 1.0.49）| v1.0.38、v1.0.39、v1.0.48 留下的小問題：取代只算真的改了的處數（`mutate` 可回傳 `{label}`）、尋找框不攔 Ctrl+S／O／P、全形字的全字相符、掃描頁辨識（旋轉重讀、空白頁不送、〔停止辨識〕）、長文件的行快取、同一提示只顯示一次；列印的頁碼訊息、數字欄位與存著的設定的範圍、整數像素、雙面標示、只開一個列印視窗、印表機沒回應可取消、列印時開檔等待；同一個框的連結（見 3.9.11、3.9.12、3.9.14）|
| 4.2.4（原 1.0.50）| v1.0.35、v1.0.36、v1.0.37 留下的小問題：鎖定圖層擋住拖曳與「移到圖層」、拖回原位不問簽章、面板操作保留頁面選取、收合依文件記；群組拖曳 Esc、框選頁面外的物件與選取中的框選起點、Shift＋點外框內的物件、微調先寫入、取消刪除保留選取；整個被裁掉的圖片不再算成整頁、同一張圖比對位元組、註解外觀／圖樣／Type3 用到的資源不刪、刪除與更換不重複執行、trailer /ID（見 3.9.8、3.9.9、3.9.10）|
| 4.2.5（原 1.0.51）| v1.0.29～v1.0.34、v1.0.50 留下的小問題：方向鍵微調一定寫入（`NUDGE`，任何修改、復原、存檔前先寫）、鎖定的圖層保住物件、Type3／圖樣／軟遮罩用到的圖片、`openModal` 取代未回答的視窗算取消；樣式列同值不留復原、透明度顯示實際值、填色遮罩檢查、戳記選擇器；設定檔逐鍵檢查形狀、全有或全無；右鍵的便利貼與拖曳；沒有作者的便利貼、人員名單；更新內容的巢狀清單（見 3.9.2～3.9.10）|
| 4.2.6（原 1.0.52）| v1.0.26～v1.0.28、v1.0.51 留下的小問題：授權取最寬鬆的位元（`fontLicence`）、整個嵌入的 CFF 寫成 CIDFontType0＋`/FontFile3 /OpenType`（`markOpenType`）、字面照編輯器挑（`chooseFace`）、第一次點頁面文字只讀一次字型檔、清空的編輯器選字型不改 strut；Google Fonts 429／403 不重試、讀不到的字型、「字型」頁顯示辨識進度；`usedElsewhere` 依資源記住、列印／轉存前寫入微調、設定的內部值（見 3.8、3.9.1、3.9.5、3.9.8、3.9.9）|
| 4.2.7（原 1.0.53）| v1.0.52 留下的小問題：微調一律等寫完（`flushNudge`），複製頁面、數位簽章前先寫入；行距照 Chrome 分上下（`fontBoxMeasurer`，舊區塊 `lay` 沒有記號時 `oldFirstBaselineDrop` 補回）；整個嵌入的 CFF 不寫 `/CIDToGIDMap`；清空的編輯器連選字型；字型快取的 `variable`／`weight`；轉存設定的內部值（見 3.8、3.9.5、3.9.9）|
| 4.3.0（原 1.0.54）| 文字方塊四角調整大小（等比例縮放，`scaleTextBox`；別的程式做的沒有把手）、字級輸入框（Enter 套用、小數點、〔▾〕常用字級，`parseTBSize`）（見 3.9.19）|
| 4.4.0（原 1.0.55）| 插入圖片：從網址（`imageUrlDialog`、`url:fetch` 的 `kind:'image'`、`imageKind` 依位元組判斷）（見 3.9.20）|
| 4.5.0 | 物件的複製、剪下、貼上：跨頁、跨檔，可再修改（`copyObjects`／`pasteObjects`、`turnAnnotDict`、大 stream 共用）（見 3.9.21）；版本號依大／中／小型更新重新編號（`OLD_VER`）|
| 4.6.0 | 插入的圖片做文字辨識：物件列〔辨識文字〕→ `readPictureText`（見 3.9.22）|
| 4.7.0 | 右鍵編輯選單（`formatMenu`，見 3.9.24）、圖片框選辨識（`PIC_OCR`，見 3.9.25）、多選拖曳與方向鍵微調不閃（見 3.9.23）|
| 4.7.1 | 移動時舊位置畫出物件底下的內容（`prepUnder`、`layerParts`，見 3.9.23）；選單色塊改成正方形；Esc 關色環 |
| 4.8.0 | 物件群組（`PDFE_Grp`、`loadGroups`，見 3.9.26）；只顯示單數頁／雙數頁（`S.pageFilter`、`shownPages`，見 3.9.27）|
| 4.8.1 | 留下的小問題第一批：便利貼＋微調不卡、剪下防重複、雙數頁、字級清單、群組提示、匯出設定檢查（見 3.9.28）|
| 4.8.2 | 留下的小問題第二批：文字方塊縮放比例、Ctrl+Shift+V 貼在原位置、剪下、網址圖片（data 網址、名稱、判斷）（見 3.9.29）|
| 4.8.3 | 選取時頁面不跳動（`#hint` 的 ResizeObserver，見 3.9.30）；OS/2 BMP |
| 4.8.4 | 從網頁拖進來的圖片插入到開著的 PDF（見 3.9.30）|
| 4.8.5 | 沒副檔名的圖片連結插入為圖片、轉過角度的圖片轉正再辨識（見 3.9.31）|
| 4.9.0 | 物件跨頁移動（`moveAcrossPages`、`floatGhost`）、右鍵選單貼上（`edit:cmd`）、移動時設定列不閃（`BAR_HOLD`）（見 3.9.32）|
| 4.10.0 | 分頁完整檔名、分頁清單勾選關閉（`showTabList`）、Shift 等比例縮放（見 3.9.33）|
| 4.11.0 | 頁面符合圖片（`fitPageToBox`，見 3.9.34）|
| 4.12.0 | 開啟 Word 檔（`openWordPath`、`wordToPdf`，見 3.9.35）|
| 4.12.1 | Word 開檔改以參數名稱呼叫（`psHelpers`，見 3.9.35）|
| 4.13.0 | 大型檔案不卡頓：背景畫頁面、內建 JPEG 解碼（見 3.9.36）|
| 4.14.0 | 檔案資訊：開啟時間與圖片格式（見 3.9.37）|
| 4.14.1 | 大檔讀取：串流讀檔、視窗只讀需要的段落（見 3.9.38）|
| 4.15.0 | 多核心解圖、記住畫好的畫面（見 3.9.39）|
| 4.16.0 | 七項功能：最近開啟、自動備份、頁碼浮水印、分割合併、壓縮另存、海報 A3～A0、塗黑（見 3.9.40）|
| 4.17.0 | 填寫表單、比對兩個版本（見 3.9.41）|
| 4.18.0 | 書籤、裁切頁面、圖片轉 PDF、加密另存、開啟有密碼的 PDF（見 3.9.42）|
| 4.19.0 | 量測距離與面積、批次處理（見 3.9.43）|
| 4.20.0 | 多視窗與左右並排、直接輸入頁碼（見 3.9.44）|
| 4.20.1 | 擷取圖片改成像截圖一樣（見 3.9.45）|
| 4.21.0 | 直接儲存（見 3.9.46）|
| 4.22.0 | 排列頁面的大圖預覽（見 3.9.47）|
| 4.23.0 | 多個檔案一起轉存圖片（見 3.9.48）|
| 4.23.1 | 文字辨識：大字、表格、整行（`ocrPrep`，見 3.9）|
| 4.24.0 | 開啟 PowerPoint／Excel 檔（`officeToPdf`，見 3.9.49）|
| 4.25.0 | 可搜尋 PDF（看不見的文字層，見 3.9.50）、註解清單（篩選、排序、匯出，見 3.9.51）|
| 4.26.0 | 扶正掃描頁、去除黑邊（`writeDeskew`，見 3.9.52）|
| 4.27.0 | 轉存 Word 保留原本版面（`wordLayoutSection`，見 3.9.53）|
| 4.28.0 | 我的最愛、常用文件（見 3.9.54）|
| 4.28.1 | 重新編輯文字方塊不再變全白（見 3.9.55）|
| 4.28.2 | 文字辨識中文被讀成英文（見 3.9.56）|
| 4.28.3 | 直書文字辨識（見 3.9.57）|
| 4.28.4 | 文字辨識中文被讀成數字或符號（見 3.9.58）|
| 4.29.0 | 壓縮另存（輕量化）（見 3.9.59）|
| 4.30.0 | 壓縮另存：壓到指定大小以下（見 3.9.60）|
| 4.31.0 | 有密碼的 PDF 存檔後保留開啟密碼（見 3.9.61）|
| 4.32.0 | 證件影本、灰階、紙張大小、文件屬性、轉存文字（見 3.9.62）|
| 4.33.0 | 信紙抬頭、書籤目錄、修復、長圖、Bates 編號（見 3.9.63）|
| 4.34.0 | 本機朗讀、文字檔轉 PDF、簽名去白底、打勾（見 3.9.64）|
| 4.35.0 | 工作台改版、工具搜尋、拍照掃描與辨識強化（見 3.9.65）|
| 4.36.0 | PP-OCRv5 mobile 與 Tesseract 雙引擎（見 3.9.66）|
| 4.37.0 | 框選原位改字與本機字型比對（見 3.9.67）|
| 4.42.1 | 修正修改內文時整行往右移（內文被當成靠右或置中）|
| 4.42.0 | 修改原文保持間距與對齊、多選用方向鍵移動、PDF 拖到縮圖上插入、多張圖片排開、文字方塊調整寬度、Ctrl+F／Ctrl+A、重新開啟分頁、回到剛才的位置、書籤自動命名（見 3.9.84）|
| 4.41.1 | 修正文字方塊有時不會自動換行（見 3.9.83）|
| 4.41.0 | 存檔失敗說明原因、關閉時一起儲存、視窗內容不會不見、自動換行、跨頁選字、拖曳縮圖換順序、選取空白頁、放到其他頁、搜尋忽略千分位與空格（見 3.9.83）|
| 4.40.0 | 複製表格貼進 Excel、高亮留言與回覆、搜尋結果全部標示、工具快速鍵、右鍵選單、掃描檔提示、瀏覽器列印的 PDF 可以搜尋（見 3.9.82）|
| 4.39.0 | 貼上截圖、可調整的簽名、合併保留書籤與表單、塗黑後可搜尋、選好的頁面自動帶入（見 3.9.81）|
| 4.38.0 | 選取文字、跨行搜尋、損壞檔案詢問修復、比對先對齊頁面、表單自動換行、復原紀錄省記憶體（見 3.9.80）|
| 4.37.12 | 刪頁與擷取不留下、不夾帶其他頁的內容；取代只換找到的字（見 3.9.79）|
| 4.37.11 | 編輯與選取的修正：沒改過的原文不再被重寫、Ctrl+A、Ctrl 多選（見 3.9.78）|
| 4.37.10 | 介面整理之四：文字清晰度、分頁列、設定視窗（見 3.9.77）|
| 4.37.9 | 介面整理之三：選單鍵盤、視窗游標、選檔按鈕（見 3.9.76）|
| 4.37.8 | 介面整理之二：更多選單、欄位樣式、搜尋面板（見 3.9.75）|
| 4.37.7 | 介面整理：浮水印選圖、選單分組、焦點框（見 3.9.74）|
| 4.37.6 | 模糊負金額的整筆複核與千分位逗號修正（見 3.9.73）|
| 4.37.5 | 模糊金額的單字元複核（見 3.9.72）|
| 4.37.4 | 極模糊金額中的 $ 與首位數字 5（見 3.9.71）|
| 4.37.3 | 模糊掃描件的金額辨識（見 3.9.70）|
| 4.37.2 | 低解析度掃描標點補讀（見 3.9.69）|
| 4.37.1 | 預設使用 PP-OCRv5 mobile（見 3.9.68）|

---

## 7. 已知限制與可以接著做的事

- 修改原文時，連思源黑體都沒有的字（emoji、罕用字）那一段仍是圖片，搜尋不到。
- 修改原文用系統字型：CJK 的 CFF（.otf）字型、有 VORG 的直書字型沒有實測過（測試環境沒有這類字型，只用 Inter 驗證過 CFF 的路徑）。
- 修改原文不支援斜放（不是 90° 倍數）或鏡像的文字。直書字型如果用的不是 Identity-V 編碼（例如 `ETen-B5-V`），寬度對不上，原文會改用隱藏的方式（3 Tr）拿掉。Form XObject 裡的文字只能用底色蓋住。
- 轉向或直書的文字裡如果有字型沒有的字（emoji 等），不能修改（橫書會退回圖片做法，轉向／直書沒有）。
- 文字方塊（FreeText）還不能旋轉。旋轉過的矩形、橢圓是靠外觀串流呈現，如果其他軟體重新產生外觀（例如在 Acrobat 裡改它的樣式），會變回不旋轉的樣子。
- pdf.js 解析文字方塊的 `RC` 時，會印出「XFA rich text」警告。不影響顯示，但 RC 的 XHTML 格式可以再調整。
- 還不能在程式裡「建立」新的圖層群組（只能使用 PDF 原本就有的群組，或把圖層拖進有子圖層的圖層裡）。
- 字型辨識：新安裝的字型要重開程式才讀得到。幾乎一樣的字型（Arial 與 Helvetica 系、新細明體與細明體）分數會非常接近，排序可能互換。Google 清單會過時（改名、下架的家族請求失敗會跳過，`scripts/check-google-fonts.mjs` 找得出來）。送到 Google 的是要比對的那幾個字（去重複、依碼位排序），不是原文。比對只用測試機上的字型與合成掃描驗證過，Windows 上幾百個字型的速度要實測；很緊的英文排版、離本字很遠的部首仍可能切錯（那個字會比不像而被排除）。
- 文字辨識：一次只用一種書寫方向；整頁混有直書時，直書部分要另外框選並切到「直書」。直書的辨識率比橫書低一些（測試範例 9 個字錯 1 個）。
- 安裝檔沒有程式碼簽章，Windows 會顯示 SmartScreen 警告。**使用者已決定不做程式碼簽章**（2026-11-12，看過 SignPath、Certum 開源憑證、Microsoft Store、商業 OV 憑證的比較後），不用再提。
- 加密（只有擁有者密碼、不用密碼就能開）的 PDF：v1.0.35 時「修改後另存可能打不開」的問題，從 v1.0.44 起不會發生——開檔時先解密（`readablePdf`），修改與另存都在解密後的內容上；有簽章而不解密的、或解不開的，修改一律擋下（「有加密保護」，pdf-lib 看不出加密的「快速網頁檢視」檔也一樣）。v1.0.54 補了這兩種的測試（`encrypted-open.mjs`：`lin-aes128` 修改另存、`lin-signed-aes128` 擋下）。
- `app/index.html` 是單一大檔。如果要拆成多個模組，app:// 協定和 CSP 已經支援 ES module。

### 使用者排定的待辦（依順序，一版一項）

使用者會陸續加需求，用「→」區分下一版。**從 v1.0.36 起（使用者 2026-11-13）：待辦做好就直接發佈，不用先給預覽、不用等使用者說「發佈」；有不確定的地方以自己的判斷先做，出問題再回頭修。**發佈前仍跑 `npm run check`、`npm run test:e2e` 與一次全分支審查（都是自動的）。

使用者說「簡單的先提前做」：小修正和簡單的功能可以插隊先做（v1.0.25 就是檢視列修正＋排列頁面）。

接著（使用者 2026-11-14「接著修正再發佈」）：把各版最後檢查留下的小問題依功能分批修正，每批一版：
1. 之後的修正版（第三碼）：分支 `wip/leftovers-53`（暫停中，計畫 `docs/superpowers/plans/2026-11-15-leftovers-53.md`、進度在同名 `.progress.md`）：加密檔測試（已完成）、便利貼開著＋微調等待的卡住、剪下連按、v1.0.53 與 v1.0.54 留下的小問題。使用者 2026-11-16：「先從現在起我新增的指令開始做／之前的錯誤如果不大後續再繼續慢慢修正」——新需求優先。

每批的清單在 `docs/superpowers/deferred-minors.md`（依版本列出；一批發佈後，把那幾版的段落刪掉）。只跟測試或文件有關、或已經不成立的項目，記成判斷（Ruling），不改程式。

---

## 8. 和使用者合作的方式

- 使用者用繁體中文溝通，訊息通常很短，例如「直接做」「再幫我新增…」。需求清楚就直接做，做完附上截圖說明。
- 每個功能完成後，都會**發布一個新版本**：改版本號、寫版本說明、推送、確認 Actions 成功，再附上下載連結。
- **使用者 2026-11-13：「之後的代辦做好都先直接發佈／不用先問我，有問題可以先以你的判斷先做／之後有出現問題我們再回頭來修」。** 待辦依序做完就發佈、接著做下一項；回報精簡（做了什麼＋下載連結）。
- 介面上的按鈕要是彩色的，滑鼠移上去要變黃色；暗色模式也要看得清楚。
- **不要自己覆蓋使用者的原檔**：預設另存新檔；只有使用者選了〔儲存〕（直接儲存）才存回原檔，而且先備份原檔（3.9.46）。
- Git 提交訊息用英文，結尾加上 Co-Authored-By 等標記。

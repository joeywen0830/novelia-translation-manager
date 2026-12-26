Novelia Translation Manager 1.3.1 Portable x64
=============================================
直接解壓縮到固定位置，Windows 不需要安裝 Python、pip、Rust、Paramiko。
本機助手與更新器已由 GitHub Windows 建置工作流程封裝，安裝包須有 NTM_Start.exe 和 NTM_Update.exe。

首次使用
1. 將 GitHub Release 的 NTM-Portable-v1.3.1-win-x64.zip 解壓縮。
   若已安裝 NTM，先停止翻譯及舊 SSH 助手，再解壓到舊資料夾，
   保持 extension 資料夾路徑不變；不需要移除既有 .venv 或 Python。
2. Chrome 開啟 chrome://extensions，若原本已載入同一路徑，按重新載入；
   否則開開發人員模式，選擇載入未封裝項目，指向 extension。
3. 共享及有道無需本機助手。使用 AutoDL 才執行 NTM_Start.exe 或 Start.cmd。
   保留視窗開啟，將本次連線驗證碼貼到 NTM 的 AutoDL 頁面。
4. 租卡並依 Novelia 教學啟動 Sakura，填名稱、SSH 指令、密碼及本機連接埠。
   同一連線設定可保留上次資料，更換指令必須重新輸入密碼。
   首次連線或主機身分變更時，請核對主機識別碼（SSH 指紋）。檢查顯卡、翻譯服務及本機連接埠後才確認連線；
   再在 Novelia 測試及試譯。首次本機連接埠需手動在 Novelia 新增對應翻譯器。
5. 既有 AutoDL 加密連線設定位於 %LOCALAPPDATA%\NoveliaTranslationManager\slots.json，
   不會因免安裝版或更新而刪除。書籤、翻譯紀錄及網站設定繼續沿用。
6. SSH 停止不等於 AutoDL 取消計費。請自行到 AutoDL 關閉租用實例。

更新／回復
- 開始前先確定翻譯已結束、關閉 NTM 介面和 NTM_Start.exe。
- 雙擊 Update_NTM.cmd（不需要 Python）。它將更新器複製到暫存路徑，
  從同一 GitHub 專案的正式 Releases 下載新 ZIP、比對 SHA256、
  備份及覆寫管理程式。原始更新器本身也可被更新。
- 完成後在 Chrome 擴充功能頁重新載入。Rollback_NTM.cmd 可回復最近一次程式備份。
- 不刪除 .venv、個人設定或已加密密碼。舊 GitHub Pages 智慧書籤繼續可用。
- 啟動器及更新器為 Windows x64、未簽署的個人專案執行檔；
  可能出現 Windows SmartScreen 提示。請核對來源、Release 與 SHA256，不建議關閉防護。

Sakura 管理新版（1.3.1）
- 支援新增、修改名稱/翻譯器網址/同時翻譯數（併發數 1～100）、刪除及試翻一小段。
- 修改或刪除前先停止翻譯器，刪除需確認。工具在原站實際儲存並核對清單。
- 測試結果包含原站試譯結果或實際錯誤；超時或無明確結果不自動啟動。
- 原先已自行儲存的等待秒數不會被覆蓋，建議若原本只有 30 秒，可到「測試與設定」改成 90 秒。
- 調整同時翻譯數不會增加共享服務額度，仍應遵守 Novelia 及服務提供方規則。

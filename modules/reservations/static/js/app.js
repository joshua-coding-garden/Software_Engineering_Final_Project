
// ==========================================
// Campus Booking
// 校園空間與物品預約借用系統
// ==========================================

document.addEventListener("DOMContentLoaded", function () {

    // ======================================
    // 01. 借用紀錄即時搜尋
    // ======================================

    const searchInput = document.getElementById("recordSearch");

    const rows = document.querySelectorAll(".reservation-row");

    const recordCount = document.getElementById("recordCount");

    const noSearchResults = document.getElementById("noSearchResults");


    function searchReservations() {

        if (!searchInput) {
            return;
        }

        const keyword = searchInput.value
            .trim()
            .toLowerCase();

        let visibleCount = 0;

        rows.forEach(function (row) {

            const content = (row.dataset.search || "")
                .toLowerCase();

            const matched = content.includes(keyword);

            row.hidden = !matched;

            if (matched) {
                visibleCount++;
            }

        });

        if (recordCount) {

            recordCount.textContent = visibleCount;

        }

        if (noSearchResults) {

            noSearchResults.hidden =
                visibleCount !== 0 ||
                rows.length === 0;

        }

    }


    if (searchInput) {

        searchInput.addEventListener(
            "input",
            searchReservations
        );

        searchReservations();

    }


    // ======================================
    // 02. 借用物品選取數量
    // ======================================

    const itemCheckboxes = document.querySelectorAll(
        'input[name="item_ids"]'
    );

    const selectedCount = document.getElementById(
        "selectedCount"
    );

    const selectedCountEn = document.getElementById(
        "selectedCountEn"
    );

    const clearItems = document.getElementById(
        "clearItems"
    );


    function updateItemCount() {

        let count = 0;

        itemCheckboxes.forEach(function (checkbox) {

            if (checkbox.checked) {
                count++;
            }

            // 沒勾選的物品，數量欄位停用：不會送出，也不會擋住表單驗證
            const quantity = checkbox
                .closest(".item-option")
                .querySelector('input[type="number"]');

            if (quantity) {
                quantity.disabled = !checkbox.checked;
            }

        });

        if (selectedCount) {

            selectedCount.textContent = count;

        }

        if (selectedCountEn) {

            selectedCountEn.textContent = count;

        }

        if (clearItems) {

            clearItems.disabled = count === 0;

        }

    }


    itemCheckboxes.forEach(function (checkbox) {

        checkbox.addEventListener(
            "change",
            updateItemCount
        );

    });


    // 清除所有選取物品

    if (clearItems) {

        clearItems.addEventListener("click", function () {

            itemCheckboxes.forEach(function (checkbox) {

                checkbox.checked = false;

            });

            updateItemCount();

        });

    }


    // 開啟編輯頁面時也要顯示目前數量

    updateItemCount();


    // ======================================
    // 03. 操作成功及失敗通知
    // ======================================

    const toast = document.getElementById("toast");

    const toastClose = document.getElementById("toastClose");


    if (toast) {

        let timer = null;


        function closeToast() {

            clearTimeout(timer);

            toast.remove();

        }


        function startTimer() {

            clearTimeout(timer);

            timer = setTimeout(closeToast, 5000);

        }


        if (toastClose) {

            toastClose.addEventListener(
                "click",
                closeToast
            );

        }


        // 成功通知五秒後自動關閉

        if (toast.classList.contains("toast-success")) {

            startTimer();

            toast.addEventListener("mouseenter", function () {

                clearTimeout(timer);

            });

            toast.addEventListener("mouseleave", startTimer);

            toast.addEventListener("focusin", function () {

                clearTimeout(timer);

            });

            toast.addEventListener("focusout", function (event) {

                if (!toast.contains(event.relatedTarget)) {

                    startTimer();

                }

            });

        }

    }


    // 清除網址中的 notice 參數

    const currentUrl = new URL(window.location.href);

    if (currentUrl.searchParams.has("notice")) {

        currentUrl.searchParams.delete("notice");

        window.history.replaceState(
            null,
            "",
            currentUrl
        );

    }


    // ======================================
    // 04. 中英文確認視窗
    // ======================================

    const dialog = document.getElementById("confirmDialog");

    const title = document.getElementById("confirmTitle");

    const titleEn = document.getElementById("confirmTitleEn");

    const message = document.getElementById("confirmMessage");

    const messageEn = document.getElementById("confirmMessageEn");

    const icon = document.getElementById("confirmIcon");

    const confirmButtonZh = document.getElementById(
        "confirmButtonZh"
    );

    const confirmButtonEn = document.getElementById(
        "confirmButtonEn"
    );


    let pendingForm = null;
    let pendingSubmitter = null;

    let approvedForm = null;


    if (!dialog) {
        return;
    }


    const forms = document.querySelectorAll(
        "form[data-confirm]"
    );


    forms.forEach(function (form) {

        form.addEventListener("submit", function (event) {

            // 已經確認，直接允許送出

            if (approvedForm === form) {
                return;
            }



            const mode = form.dataset.confirm;

            const configs = {
                delete: [
                    "確認刪除申請", "Confirm Deletion",
                    "確定要刪除這筆借用申請嗎？刪除後將無法復原。",
                    "Are you sure you want to delete this reservation?",
                    "確認刪除", "Delete Reservation"
                ],
                submit: [
                    "確認送出申請", "Confirm Submission",
                    "確定要正式送出這筆借用申請嗎？",
                    "Are you sure you want to submit this reservation?",
                    "確認送出", "Submit Reservation"
                ],
                borrow: [
                    "確認借出", "Confirm Checkout",
                    "確定已將教室鑰匙及物品交付申請者？",
                    "Have the keys and equipment been handed over?",
                    "確認借出", "Confirm Checkout"
                ],
                return: [
                    "確認歸還", "Confirm Return",
                    "確定教室鑰匙及借用物品皆已歸還？",
                    "Have all keys and equipment been returned?",
                    "確認歸還", "Confirm Return"
                ],
                delete_item: [
                    "確認刪除物品", "Confirm Deletion",
                    "確定要刪除這個物品嗎？刪除後將無法復原。",
                    "Are you sure you want to delete this equipment?",
                    "確認刪除", "Delete Equipment"
                ]
            };

            // 刪除類的操作用紅色的警告樣式
            const danger = mode === "delete" || mode === "delete_item";

            const config = configs[mode] || configs.submit;

            if (typeof dialog.showModal !== "function") {
                if (!window.confirm(config[2] + "\n\n" + config[3])) {
                    event.preventDefault();
                }
                return;
            }

            event.preventDefault();
            pendingForm = form;
            pendingSubmitter = event.submitter;

            title.textContent = config[0];
            titleEn.textContent = config[1];
            message.textContent = config[2];
            messageEn.textContent = config[3];
            confirmButtonZh.textContent = config[4];
            confirmButtonEn.textContent = config[5];
            icon.textContent = danger ? "!" : "✓";
            dialog.dataset.mode = danger ? "delete" : "submit";

            dialog.returnValue = "cancel";

            dialog.showModal();

        });

    });


    // ======================================
    // 05. 確認後正式執行操作
    // ======================================

    dialog.addEventListener("close", function () {

        const form = pendingForm;
        const submitter = pendingSubmitter;
        pendingSubmitter = null;

        pendingForm = null;


        if (
            dialog.returnValue === "confirm"
            && form
        ) {

            approvedForm = form;

            try {

                if (submitter) {
                    form.requestSubmit(submitter);
                } else {
                    form.requestSubmit();
                }

            } finally {

                approvedForm = null;

            }

        }

    });

});

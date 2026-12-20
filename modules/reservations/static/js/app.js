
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

    const recordCountEn = document.getElementById("recordCountEn");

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

        if (recordCountEn) {

            recordCountEn.textContent = visibleCount;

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

    // 必借的物品（鑰匙）是鎖住的勾選框（data-required），一起算進已選數量，但不能清除
    const itemCheckboxes = document.querySelectorAll(
        'input[type="checkbox"][name="item_ids"], input[type="checkbox"][data-required]'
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

        // 可以清除的（不是必借的）已選物品數
        let clearable = 0;

        itemCheckboxes.forEach(function (checkbox) {

            if (checkbox.checked) {
                count++;

                if (!checkbox.hasAttribute("data-required")) {
                    clearable++;
                }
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

            clearItems.disabled = clearable === 0;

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

                if (!checkbox.hasAttribute("data-required")) {
                    checkbox.checked = false;
                }

            });

            updateItemCount();

        });

    }


    // 開啟編輯頁面時也要顯示目前數量

    updateItemCount();


    // ======================================
    // 02-1. 借用物品這個時段還剩幾個可借
    // ======================================

    const itemGrid = document.querySelector(
        ".item-grid[data-availability-url]"
    );

    const reserveDate = document.getElementById("reserve_date");
    const startTime = document.getElementById("start_time");
    const endTime = document.getElementById("end_time");

    if (itemGrid && reserveDate && startTime && endTime) {

        const leftLabels = itemGrid.querySelectorAll(
            "[data-item-left]"
        );

        let availabilityTimer = null;
        let availabilityRequest = 0;


        // 中文一行、英文小字一行（setBi 在每頁都會載入的 /static/site-header.js）

        function showTotal(label) {

            delete label.dataset.available;
            setBi(
                label,
                "共 " + label.dataset.total + " 個\n"
                + label.dataset.total + " in total"
            );

        }


        // 日期或時間還沒填完整：只顯示總數量

        function showTotals() {

            leftLabels.forEach(showTotal);

            markShortage();

        }


        // 勾選的數量超過這個時段可借的數量時，文字變紅提醒

        function markShortage() {

            leftLabels.forEach(function (label) {

                const quantity = label
                    .closest(".item-qty")
                    .querySelector('input[type="number"]');

                const short = (
                    label.dataset.available !== undefined
                    && quantity
                    && !quantity.disabled
                    && Number(quantity.value) > Number(label.dataset.available)
                );

                label.classList.toggle("item-short", Boolean(short));

            });

        }


        function loadAvailability() {

            if (!reserveDate.value || !startTime.value || !endTime.value) {

                availabilityRequest++;
                showTotals();
                return;

            }

            const params = new URLSearchParams({
                reserve_date: reserveDate.value,
                start_time: startTime.value,
                end_time: endTime.value
            });

            if (itemGrid.dataset.reservationId) {
                params.set("reservation_id", itemGrid.dataset.reservationId);
            }

            // 連續修改時間時，只採用最後一次查詢的結果
            const request = ++availabilityRequest;

            fetch(itemGrid.dataset.availabilityUrl + "?" + params, {
                headers: { Accept: "application/json" }
            })
                .then(function (response) {

                    if (!response.ok) {
                        throw new Error(response.status);
                    }

                    return response.json();

                })
                .then(function (data) {

                    if (request !== availabilityRequest) {
                        return;
                    }

                    const items = {};

                    data.items.forEach(function (item) {
                        items[item.id] = item;
                    });

                    leftLabels.forEach(function (label) {

                        const item = items[label.dataset.itemLeft];

                        if (!item) {

                            showTotal(label);
                            return;

                        }

                        label.dataset.available = item.available;

                        setBi(label, item.available > 0
                            ? "可借 " + item.available + "／共 " + item.total
                                + "\n" + item.available + " of " + item.total + " available"
                            : "這個時段已借完（共 " + item.total + "）"
                                + "\nNone left for this time (" + item.total + " in total)");

                    });

                    markShortage();

                })
                .catch(function () {

                    if (request === availabilityRequest) {
                        showTotals();
                    }

                });

        }


        function scheduleAvailability() {

            clearTimeout(availabilityTimer);
            availabilityTimer = setTimeout(loadAvailability, 250);

        }


        [reserveDate, startTime, endTime].forEach(function (input) {

            input.addEventListener("input", scheduleAvailability);
            input.addEventListener("change", scheduleAvailability);

        });

        // 改數量、勾選或取消勾選時重新檢查是否超過
        itemGrid.addEventListener("input", markShortage);
        itemGrid.addEventListener("change", markShortage);

        if (clearItems) {
            clearItems.addEventListener("click", markShortage);
        }

        // 編輯或從週表帶入時間時，一打開就顯示
        loadAvailability();

    }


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

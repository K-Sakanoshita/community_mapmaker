// Window Control(progress&message)
class WinCont {
    #spinnerRequests = new Set();
    constructor() {
        this.splashObj;
        this.detail = false;				// viewDetail表示中はtrue
        this.sidebarSize = 0;
        this.snowAnimId = null;
        this.yesNoObj;
        this.imageObserver = null;
        this.sidebarResizeInitialized = false;
        this.sidebarWidthRatio = null;
        this.sidebarHeightRatio = null;
        this.sidebarResizeFrame = null;
        this.loadingStatusMessage = "";
        this.mapStatusMessage = "";
    }

    playback(view) {
        let display = view ? "remove" : "add";
        document.getElementById("list_playback_control")?.classList[display]("d-none");
    }

    download(view) {
        let display = view ? "remove" : "add";
        list_download.classList[display]("d-none");
    }

    viewSplash(mode) {
        if (window !== window.parent) return;
        const modalEl = document.getElementById('splashImage');
        const splashSrc = document.getElementById('splashSrc'); // 実際のIDに合わせてください
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: "static", keyboard: false });

        if (mode) {
            splashSrc.setAttribute("src", window.withAppAssetVersion(Conf.etc.splashUrl));
            modal.show();
            this.splashObj = modal;
        } else {
            // モーダル内にフォーカスが残っていたら、閉じる前に外へ逃がす
            if (modalEl.contains(document.activeElement)) document.activeElement.blur();
            modal.hide();
            this.splashObj = modal;
        }
    }

    spinner(view, request = "map") {
        const wasVisible = this.#spinnerRequests.size > 0;
        if (view) this.#spinnerRequests.add(request);
        else this.#spinnerRequests.delete(request);
        const visible = this.#spinnerRequests.size > 0;
        try {
            globalSpinner.classList.toggle("d-none", !visible);
            image_spinner.classList.toggle("d-none", !visible);
            if (!visible) this.loadingStatusMessage = "";
            else if (!wasVisible || (!view && request === "map")) {
                this.loadingStatusMessage = glot.get("loading_message").trim();
            }
            this.renderGlobalStatus();
        } catch (error) {
            console.log("no spinner");
        }
    }

    setLoadingStatus(message) {
        this.loadingStatusMessage = String(message ?? "").trim();
        this.renderGlobalStatus();
    }

    setMapStatus(message) {
        this.mapStatusMessage = String(message ?? "").trim();
        this.renderGlobalStatus();
    }

    renderGlobalStatus() {
        globalMessage.textContent = [this.loadingStatusMessage, this.mapStatusMessage]
            .filter(Boolean)
            .join(" / ");
    }

    scrollHint() {
        if (images.scrollWidth > images.clientWidth) {
            console.log("scrollHint: Start.");
            const rect = images.getBoundingClientRect();            // 対象要素の座標を取得
            scrollHand.style.left = `${rect.left + window.scrollX}px`;
            scrollHand.style.width = `${rect.width}px`;
            scrollHand.style.top = `${rect.top + window.scrollY + rect.height / 2 - 8}px`;
            scrollHand.classList.remove("d-none")
            setTimeout(() => {
                scrollHand.classList.add("d-none")
                console.log("scrollHint: End.");
            }, 3000);
            return true;
        }
        return false;
    }

    // open modal window(p: title,message,append,openid)
    // append: append button(Conf.menu.modalButton)
    makeDetail(p) {
        this.clearPoiStatusMarker();
        const showPlayback = Conf.listTable?.playback?.view === true
            && Array.isArray(p.timelineEntries) && p.timelineEntries.length > 0
            && Boolean(document.getElementById("list_position"));
        this.setDetailHeaderMode(true, showPlayback);
        document.getElementById("btmWindow_title").innerHTML = p.title;
        document.getElementById("btmWindow_message").innerHTML = p.message;

        winCont.setProgress(0);
        let chtml = "";
        if (p.append !== undefined) {
            p.append.forEach((p) => {        // append button
                let glotName = glot.get(p.btn_glot_name)
                if (p.editMode == Conf.etc.editMode || p.editMode == undefined) {
                    chtml += `<div class="col-12 text-center"><button class="${p.btn_class}" onclick="${p.code}"><i class="${p.icon_class}"></i>`;
                    chtml += ` ${glotName == null ? "" : glotName}</button></div>`;
                }
            })
        }
        btmWindow_message.insertAdjacentHTML("beforeend", chtml);
        const detailMenu = document.getElementById("detailMenu")
        detailMenu.classList.remove("d-none")
        if (Conf.etc?.poiStatusOnMap === true && p.poi) this.showPoiStatusAt(p.poi);
        if (showPlayback) cMapMaker.setDetailPlaybackEntries(p.timelineEntries, p.openid);
        if (p.openid !== undefined) {
            let act = document.getElementById(p.openid.replace("/", ""));
            if (act !== null) act.scrollIntoView(); // 指定したidのactivityがあればスクロール
        }
    }

    clearPoiStatusMarker() {
        this.poiStatusMarker?.remove();
        this.poiStatusMarker = null;
    }

    showPoiStatusAt({ id, lnglat }) {
        if (!Array.isArray(lnglat) || !lnglat.slice(0, 2).every(Number.isFinite) || lnglat.length < 2 || !mapLibre.map) return;
        const buttons = ["visited", "favorite"].map(kind => document.getElementById(kind)).filter(Boolean);
        if (!buttons.length) return;

        const controls = document.createElement("div");
        controls.className = "map-poi-status-controls";
        for (const event of ["click", "mousedown", "touchstart"]) {
            controls.addEventListener(event, input => input.stopPropagation());
        }
        for (const button of buttons) {
            const copy = button.cloneNode(true);
            copy.removeAttribute("id");
            copy.removeAttribute("onclick");
            copy.dataset.poiStatus = button.id;
            copy.addEventListener("click", () => cMapMaker.togglePoiStatus(button.id));
            controls.appendChild(copy);
        }
        const photoSize = poiCont.photoMarkers?.entries.get(id)?.item?.size;
        const offset = Number.isFinite(photoSize) ? Math.max(16, Math.min(96, photoSize)) / 2 + 23 : 39;
        this.poiStatusMarker = new maplibregl.Marker({ element: controls, anchor: "left", offset: [offset, 0] })
            .setLngLat(lnglat).addTo(mapLibre.map);
    }

    syncPoiStatusMarker() {
        for (const button of this.poiStatusMarker?.getElement().querySelectorAll("[data-poi-status]") ?? []) {
            const original = document.getElementById(button.dataset.poiStatus);
            if (!original) continue;
            const pressed = original.getAttribute("aria-pressed") === "true";
            button.setAttribute("aria-pressed", String(pressed));
            const icon = button.querySelector("i");
            icon?.classList.toggle("fa-solid", pressed);
            icon?.classList.toggle("fa-regular", !pressed);
        }
    }

    setDetailHeaderMode(viewDetail, showPlayback = false) {
        const listHeader = document.getElementById("listHeader");
        const sidebarChange = document.getElementById("sidebarChange");
        const destination = document.getElementById(viewDetail ? "detailWindowControls" : "listWindowControls");
        listHeader?.classList.toggle("d-none", viewDetail);
        if (sidebarChange && destination && sidebarChange.parentElement !== destination) {
            destination.appendChild(sidebarChange);
        }
        if (Conf.listTable?.playback?.view !== true) return;
        const controls = document.getElementById("list_playback_control");
        const anchor = showPlayback
            ? document.getElementById("detailArea")
            : document.getElementById("timelinePlaybackSummary") ?? document.getElementById("listArea");
        if (controls && anchor && controls.nextElementSibling !== anchor) anchor.before(controls);
    }

    // 「はい」「いいえ」を質問するモーダル
    // p: title,message,yesText,noText,callback,yesClass,noClass
    confirm(p = {}) {
        return new Promise((resolve) => {
            const glotText = (key, fallback) => {
                if (typeof glot !== "undefined" && typeof glot.get === "function") {
                    const text = glot.get(key);
                    return text == null ? fallback : text;
                }
                return fallback;
            };

            const modalId = "yesNoModal";
            let modalEl = document.getElementById(modalId);

            if (modalEl == null) {
                document.body.insertAdjacentHTML("beforeend", `
                <div id="${modalId}" class="modal" tabindex="-1" role="dialog" aria-labelledby="yesNoModalTitle" aria-hidden="true">
                    <div class="modal-dialog modal-dialog-centered" role="document">
                        <div class="modal-content">
                            <div class="modal-header">
                                <h5 class="modal-title" id="yesNoModalTitle"></h5>
                            </div>
                            <div class="modal-body" id="yesNoModalMessage"></div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-secondary" id="yesNoModalNo"></button>
                                <button type="button" class="btn btn-primary" id="yesNoModalYes"></button>
                            </div>
                        </div>
                    </div>
                </div>`);
                modalEl = document.getElementById(modalId);
            }

            const titleEl = document.getElementById("yesNoModalTitle");
            const messageEl = document.getElementById("yesNoModalMessage");
            const yesBtn = document.getElementById("yesNoModalYes");
            const noBtn = document.getElementById("yesNoModalNo");

            titleEl.innerHTML = p.title || glotText("confirm", "確認");
            messageEl.innerHTML = p.message || "";
            yesBtn.innerHTML = p.yesText || glotText("yes", "はい");
            noBtn.innerHTML = p.noText || glotText("no", "いいえ");
            yesBtn.className = p.yesClass || "btn btn-primary";
            noBtn.className = p.noClass || "btn btn-secondary";

            let answered = false;
            const modal = bootstrap.Modal.getOrCreateInstance(modalEl, { backdrop: "static", keyboard: false });

            const finish = (answer, hide) => {
                if (answered) return;
                answered = true;

                if (typeof p.callback === "function") { p.callback(answer); }
                resolve(answer);

                if (hide !== false) {
                    if (modalEl.contains(document.activeElement)) { document.activeElement.blur(); }
                    modal.hide();
                }
            };
            yesBtn.onclick = () => finish(true);
            noBtn.onclick = () => finish(false);

            modalEl.addEventListener("hidden.bs.modal", () => { finish(false, false); }, { once: true });

            modal.show();
            this.yesNoObj = modal;
        });
    }

    getSidebarDefaultHeightRatio() {
        const ratio = Conf.sideBar?.defaultHeightRatio;
        return Number.isFinite(ratio) && ratio > 0 && ratio < 1 ? ratio : 0.35;
    }

    getSidebarMinimumSize(isWide, total) {
        if (isWide) return 48;
        const headerHeight = document.getElementById("btmHeader")?.clientHeight || 48;
        return Math.min(total * 0.1, headerHeight);
    }

    applySidebarDragSize(requestedSize, isWide) {
        const topPane = document.getElementById("top-pane");
        const btmPane = document.getElementById("bottom-pane");
        const minimap = document.getElementById("mini-map");
        const sideChg = document.getElementById("sidebarChange");
        const total = isWide ? window.innerWidth : window.innerHeight;
        const minListSize = this.getSidebarMinimumSize(isWide, total);
        const maxListSize = isWide ? Math.min(total * 0.7, total - 320) : total * 0.9;
        const listSize = Math.min(Math.max(requestedSize, minListSize), maxListSize);
        const mapSize = Math.max(0, total - listSize);

        [topPane, btmPane, mapid].forEach((element) => {
            element.getAnimations().forEach((animation) => animation.cancel());
        });
        this.sidebarSize = 2;
        btmPane.classList.remove("sidebar-minimized");
        const sideMin = document.getElementById("sidebarMinimize");
        sideMin.disabled = false;
        sideChg.innerHTML = "<i class='fa-regular fa-window-maximize' aria-hidden='true'></i>";
        sideChg.setAttribute("aria-label", glot.get("sidebar_maximizeList"));
        sideChg.title = glot.get("sidebar_maximize");
        cMapMaker.status = "moveing";
        if (isWide) {
            this.sidebarWidthRatio = listSize / total;
            topPane.style.width = `${mapSize}px`;
            btmPane.style.width = `${listSize}px`;
            mapid.style.width = `${mapSize}px`;
        } else {
            this.sidebarHeightRatio = listSize / total;
            topPane.style.height = `${mapSize}px`;
            btmPane.style.height = `${listSize}px`;
            mapid.style.height = `${mapSize}px`;
            minimap.style.height = `${Math.max(total / 6, Conf.minimap.height)}px`;
        }
        mapLibre.map.resize();
    }

    // Retain the last rendered map while WebGL reallocates its drawing buffer.
    beginSidebarMapPreview() {
        this.clearSidebarMapPreview();
        const map = mapLibre.map;
        const source = map.getCanvas();
        const preview = document.createElement("canvas");
        preview.className = "sidebar-map-preview";
        preview.setAttribute("aria-hidden", "true");
        const state = { map, preview, capture: null, finish: null };
        this.sidebarMapPreview = state;
        state.capture = () => {
            if (this.sidebarMapPreview !== state || !source.width || !source.height) return;
            try {
                preview.width = source.width;
                preview.height = source.height;
                // Capture inside render: preserveDrawingBuffer is not required.
                const context = preview.getContext("2d");
                if (!context) return;
                context.drawImage(source, 0, 0);
                map.getCanvasContainer().appendChild(preview);
            } catch (error) {
                console.warn("Sidebar map preview unavailable:", error);
            }
        };
        map.once("render", state.capture);
        map.triggerRepaint();
    }

    finishSidebarMapPreview() {
        const state = this.sidebarMapPreview;
        if (!state) return;
        state.map.off("render", state.capture);
        state.finish = () => {
            if (this.sidebarMapPreview === state) this.clearSidebarMapPreview();
        };
        state.map.once("render", state.finish);
        state.map.triggerRepaint();
    }

    clearSidebarMapPreview() {
        const state = this.sidebarMapPreview;
        if (!state) return;
        state.map.off("render", state.capture);
        if (state.finish) state.map.off("render", state.finish);
        state.preview.remove();
        this.sidebarMapPreview = null;
    }

    initSidebarResize() {
        if (this.sidebarResizeInitialized) return;

        const handle = document.getElementById("sidebarResizeHandle");
        if (!handle) return;

        let dragging = false;
        let isWide = false;
        let requestedSize = 0;

        const applyDrag = () => {
            this.sidebarResizeFrame = null;
            this.applySidebarDragSize(requestedSize, isWide);
        };

        const finishDrag = (event) => {
            if (!dragging) return;
            dragging = false;
            if (this.sidebarResizeFrame !== null) {
                cancelAnimationFrame(this.sidebarResizeFrame);
                applyDrag();
            }
            document.body.classList.remove("is-resizing-sidebar");
            document.body.style.removeProperty("cursor");
            if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
            const topPane = document.getElementById("top-pane");
            if (isWide) mapid.style.width = `${topPane.clientWidth}px`;
            else mapid.style.height = `${topPane.clientHeight}px`;
            mapLibre.start();
            mapLibre.map.resize();
            this.finishSidebarMapPreview();
            cMapMaker.status = "normal";
        };

        handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0 || this.sidebarSize === 0) return;
            event.preventDefault();
            dragging = true;
            isWide = window.matchMedia('(min-width: 1080px)').matches;
            requestedSize = isWide ? window.innerWidth - event.clientX : window.innerHeight - event.clientY;
            handle.setPointerCapture(event.pointerId);
            document.body.classList.add("is-resizing-sidebar");
            document.body.style.cursor = isWide ? "col-resize" : "row-resize";
            // 地図は表示枠と同じ大きさに保ち、ドラッグ中に中心が飛ぶのを防ぐ。
            mapLibre.stop(false);
            this.beginSidebarMapPreview();
        });

        handle.addEventListener("pointermove", (event) => {
            if (!dragging) return;
            event.preventDefault();
            requestedSize = isWide ? window.innerWidth - event.clientX : window.innerHeight - event.clientY;
            if (this.sidebarResizeFrame === null) this.sidebarResizeFrame = requestAnimationFrame(applyDrag);
        });

        handle.addEventListener("pointerup", finishDrag);
        handle.addEventListener("pointercancel", finishDrag);
        this.sidebarResizeInitialized = true;
    }

    animateSidebarMapSize(dimension, from, to) {
        mapid.style[dimension] = `${from}px`;
        const animation = mapid.animate([
            { [dimension]: `${from}px` }, { [dimension]: `${to}px` }
        ], { duration: 200, easing: 'ease-out', fill: 'forwards' });
        const resizeMap = () => {
            mapLibre.map.resize();
            if (animation.playState === 'running') requestAnimationFrame(resizeMap);
        };
        requestAnimationFrame(resizeMap);
    }

    // サイドバーのサイズ設定(mode:空は非表示 / view:表示 / change:通常・最大・復元 / mini:操作部のみ表示 / list:リスト表示 / redraw:再表示)
    setSidebar(mode, heightRatio = null) {
        return new Promise((resolve, reject) => {
            const onAnimationError = error => {
                // A newer resize/drag cancels the previous layout animation.
                // Settle its caller without applying stale dimensions.
                if (error?.name === "AbortError") resolve();
                else reject(error);
            };
            const topPane = document.getElementById("top-pane");
            const btmPane = document.getElementById("bottom-pane");
            const sideMin = document.getElementById("sidebarMinimize");
            const sideChg = document.getElementById("sidebarChange");
            //const closeDetail = document.getElementById("closeDetail");
            const minimap = document.getElementById("mini-map");
            const isWide = window.matchMedia('(min-width: 1080px)').matches;
            let oldSize = this.sidebarSize;

            this.sidebarSize =
                mode === "redraw" ? oldSize :
                    mode === "mini" ? 1 :
                        mode === "view" ? 2 :
                            mode === "list" ? 2 :
                                mode === "viewMax" ? 3 :
                                    mode === "change" && this.sidebarSize == 1 ? 2 :
                                        mode === "change" && this.sidebarSize == 2 ? 3 :
                                    mode === "change" && this.sidebarSize == 3 ? 2 :
                                            (mode === "" || mode == undefined) && !Conf.sideBar.everyView ? 0 : this.sidebarSize;
            // 固定幅スタイルはアニメーション後に適用する。
            btmPane.classList.remove("sidebar-minimized");
            sideMin.disabled = this.sidebarSize === 1;
            if (oldSize == this.sidebarSize && mode !== "redraw" && heightRatio === null) { resolve(); return } // サイズ変更があった場合のみレイアウト変更

            // インライン寸法を外す前に現在の表示サイズを保存する。
            // 外した後の offsetHeight/offsetWidth は内容全体のサイズに膨らむため、
            // それを開始値にすると一度最大化してから目標サイズへ縮むように見える。
            const currentTopRect = topPane.getBoundingClientRect();
            const currentBottomRect = btmPane.getBoundingClientRect();
            const currentMapRect = mapid.getBoundingClientRect();

            // ブレークポイントをまたいだ際に、前のレイアウトのアニメーションと
            // !important付きインライン寸法を残さない。同じサイズへの表示要求では、
            // 先行中のアニメーションを中断しない。
            [topPane, btmPane, mapid].forEach(element => {
                element.getAnimations().forEach(animation => animation.cancel());
            });

            if (this.sidebarSize == 0) geoCont.clearPolygon()
            if (!isWide) {  // 縦長画面の場合
                mapid.style.removeProperty('height');
                topPane.style.removeProperty('height');
                btmPane.style.removeProperty('height');
                mapid.style.setProperty('width', '100vw', 'important');
                topPane.style.setProperty('width', '100vw', 'important');
                btmPane.style.setProperty('width', '100vw', 'important');
                article.style["flex-direction"] = "column";

                const maxHeight = window.innerHeight
                let btmHeight, topHeight
                const isNormalSize = this.sidebarSize === 2;
                sideChg.innerHTML = `<i class='fa-regular fa-window-${isNormalSize ? "maximize" : "restore"}' aria-hidden='true'></i>`;
                sideChg.setAttribute("aria-label", isNormalSize ? glot.get("sidebar_maximizeList") : glot.get("sidebar_restoreList"));
                sideChg.title = isNormalSize ? glot.get("sidebar_maximize") : glot.get("sidebar_restore");

                let mapsize = 0;
                switch (this.sidebarSize) {
                    case 0: btmHeight = 0; break;
                    case 1: btmHeight = this.getSidebarMinimumSize(false, maxHeight); break;
                    case 2:
                        if (heightRatio !== null) this.sidebarHeightRatio = heightRatio;
                        btmHeight = heightRatio !== null || mode === "redraw" && this.sidebarHeightRatio !== null
                            ? maxHeight * this.sidebarHeightRatio : maxHeight * this.getSidebarDefaultHeightRatio()
                        mapsize = Math.max(maxHeight / 6, Conf.minimap.height);
                        break;
                    case 3:
                        btmHeight = maxHeight
                        mapsize = maxHeight - (btmPane.clientHeight);
                        break;
                }
                minimap.style.height = `${mapsize}px`
                topHeight = maxHeight - btmHeight;
                // Keep the last map viewport while the list covers its pane.
                const mapHeight = topHeight || currentMapRect.height || maxHeight;

                cMapMaker.status = "moveing"
                mapLibre.stop(false);
                this.animateSidebarMapSize('height', currentMapRect.height, mapHeight);
                //console.log("top: " + topPane.offsetHeight + "px -> " + topHeight + "px")
                //console.log("btm: " + (maxHeight - topPane.offsetHeight) + "px -> " + btmHeight + "px")
                btmPane.animate([
                    { height: currentBottomRect.height + "px" }, { height: btmHeight + "px" }
                ], { duration: 200, easing: 'ease-out', fill: 'forwards' });
                topPane.animate([
                    { height: currentTopRect.height + "px" }, { height: topHeight + "px" }
                ], { duration: 200, easing: 'ease-out', fill: 'forwards' }).finished.then(() => {
                    topPane.style.height = `${topHeight}px`;  // 念のため明示
                    btmPane.style.height = `${btmHeight}px`;  // 念のため明示
                    mapid.style.height = `${mapHeight}px`
                    btmPane.classList.toggle("sidebar-minimized", this.sidebarSize === 1);
                    mapLibre.start()
                    mapLibre.map.resize()
                    cMapMaker.status = "normal"
                    resolve()
                }).catch(onAnimationError)
            } else {    // 横長画面の場合
                mapid.style.removeProperty('width');
                topPane.style.removeProperty('width');
                btmPane.style.removeProperty('width');
                mapid.style.height = "100vh";
                topPane.style.setProperty('height', '100vh', 'important');
                btmPane.style.setProperty('height', '100vh', 'important');
                article.style["flex-direction"] = "row";

                const isNormalSize = this.sidebarSize === 2;
                sideChg.innerHTML = `<i class='fa-regular fa-window-${isNormalSize ? "maximize" : "restore"}' aria-hidden='true'></i>`;
                sideChg.setAttribute("aria-label", isNormalSize ? glot.get("sidebar_maximizeList") : glot.get("sidebar_restoreList"));
                sideChg.title = isNormalSize ? glot.get("sidebar_maximize") : glot.get("sidebar_restore");

                const maxWidth = window.innerWidth;

                let btmWidth;
                switch (this.sidebarSize) {
                    case 0: btmWidth = 0; break;
                    case 1: btmWidth = this.getSidebarMinimumSize(true, maxWidth); break;
                    case 2:
                        btmWidth = mode === "redraw" && this.sidebarWidthRatio !== null
                            ? maxWidth * this.sidebarWidthRatio : 480;
                        break;
                    case 3: btmWidth = maxWidth; break;
                }
                const topWidth = Math.max(0, maxWidth - btmWidth);
                const mapWidth = topWidth || currentMapRect.width || maxWidth;
                minimap.style.height = (btmPane.clientHeight * 0.7) + "px";

                cMapMaker.status = "moveing";
                mapLibre.stop(false);
                this.animateSidebarMapSize('width', currentMapRect.width, mapWidth);

                console.log("top: " + topPane.offsetWidth + "px -> " + topWidth + "px")
                console.log("btm: " + (maxWidth - topPane.offsetWidth) + "px -> " + btmWidth + "px")
                btmPane.animate([
                    { width: currentBottomRect.width + "px" }, { width: btmWidth + "px" }
                ], { duration: 200, easing: 'ease-out', fill: 'forwards' });
                topPane.animate([
                    { width: currentTopRect.width + "px" }, { width: topWidth + "px" }
                ], { duration: 200, easing: 'ease-out', fill: 'forwards' }).finished.then(() => {
                    topPane.style.width = `${topWidth}px`;  // 念のため明示
                    btmPane.style.width = `${btmWidth}px`;  // 念のため明示
                    mapid.style.width = `${mapWidth}px`;
                    btmPane.classList.toggle("sidebar-minimized", this.sidebarSize === 1);
                    mapLibre.start()
                    mapLibre.map.resize()
                    cMapMaker.status = "normal"
                    resolve()
                }).catch(onAnimationError)

            }
        })
    }

    // 開いているモーダルにメッセージを追加
    addDetailMessage(addText, br) {
        btmWindow_message.innerHTML += `${br ? "<br>" : ""}${addText}`
    }

    // 進捗バーの表示(0-100)
    setProgress(percent) {
        const el = document.getElementById("panelProgress");
        if (!el) return;

        percent = Number(percent);
        if (!Number.isFinite(percent)) percent = 0;
        percent = Math.max(0, Math.min(100, percent));

        if (percent <= 0) {
            el.classList.add("d-none");
            el.style.width = "0%";
        } else {
            el.classList.remove("d-none");
            el.style.width = `${percent}%`;
        }
        return;
    }

    osm_open(param_text) {
        // open osm window
        window.open(`https://osm.org/${param_text.replace(/[?&]*/, "", "")}`, "_new");
    }

    menu_make(menulist, domid) {
        const dom = document.getElementById(domid);
        const template = document.createElement("div");
        template.innerHTML = Conf.menu_list.template;
        dom.innerHTML = "";
        const render = (items, container) => {
            Object.values(items).forEach(confkey => {
                let link;
                if (Array.isArray(confkey.children)) {
                    const submenu = document.createElement("details");
                    submenu.className = "menu-submenu";
                    const summary = document.createElement("summary");
                    summary.className = "dropdown-item menu-submenu-toggle";
                    const label = document.createElement("span");
                    label.setAttribute("glot-model", confkey["glot-model"]);
                    label.textContent = glot.get(confkey["glot-model"]);
                    summary.appendChild(label);
                    // Keep Bootstrap's parent dropdown open while expanding this group.
                    summary.addEventListener("click", event => event.stopPropagation());
                    const content = document.createElement("div");
                    content.className = "menu-submenu-items";
                    render(confkey.children, content);
                    if (!content.children.length) return;
                    submenu.appendChild(summary);
                    submenu.appendChild(content);
                    link = submenu;
                } else if (confkey.action === "editMode") {
                    if (!cMapMaker.editModeSwitchEnabled || !Object.keys(Conf.poiView.editZoom ?? {}).length) return;
                    link = document.createElement("button");
                    link.type = "button";
                    link.id = "editModeButton";
                    link.className = "dropdown-item d-flex align-items-center gap-2";
                    link.setAttribute("role", "menuitemcheckbox");
                    link.setAttribute("aria-checked", String(Boolean(Conf.etc.editMode)));
                    const icon = document.createElement("i");
                    icon.id = "editModeIndicator";
                    icon.className = `fa-solid ${Conf.etc.editMode ? "fa-check" : "fa-pen-to-square"}`;
                    icon.setAttribute("aria-hidden", "true");
                    const label = document.createElement("span");
                    const key = confkey["glot-model"] ?? "editMode_label";
                    label.setAttribute("glot-model", key);
                    label.textContent = glot.get(key);
                    link.appendChild(icon);
                    link.appendChild(label);
                    link.addEventListener("click", () => cMapMaker.setEditMode(!Conf.etc.editMode));
                } else if (typeof confkey.linkto === "string" && confkey.linkto.indexOf("html:") > -1) {
                    link = template.querySelector("span.dropdown-item").cloneNode(true);
                    link.innerHTML = confkey.linkto.substring(5);
                } else if (typeof confkey.linkto === "string") {
                    link = template.querySelector("a").cloneNode(true);
                    link.setAttribute("href", confkey.linkto);
                    link.setAttribute("target", confkey.linkto.indexOf("javascript:") === -1 ? "_new" : "");
                    link.querySelector("span").innerHTML = glot.get(confkey["glot-model"]);
                } else return;
                container.appendChild(link);
                if (confkey.divider) container.insertAdjacentHTML("beforeend", Conf.menu_list.divider);
            });
        };
        render(menulist, dom);
    }

    // メニューにカテゴリ追加 / 既に存在する時はtrueを返す
    addSelect(domid, text, value) {
        let dom = document.getElementById(domid);
        let newopt = document.createElement("option");
        var optlst = Array.prototype.slice.call(dom.options);
        let already = false;
        newopt.text = text;
        newopt.value = value;
        already = optlst.some((opt) => opt.value == value);
        if (!already) dom.appendChild(newopt);
        return already;
    }

    clearSelect(domid, showAutoOption = true) {
        const select = document.getElementById(domid);
        while (select.options.length > 0) select.remove(0);     // すべてのoptionを削除
        if (!showAutoOption) return;
        const placeholder = document.createElement("option");   // プレースホルダー的な "---" を追加
        placeholder.textContent = glot.get("defaultSelect");
        placeholder.value = "";
        select.appendChild(placeholder);
    }

    // ウインドウサイズ変更時の処理
    resizeWindow() {
        const target = document.activeElement?.tagName;
        if (target !== "TEXTAREA" && target !== "INPUT") {
            console.log("Window: resize.");
            let mapWidth = basic.isSmartPhone() ? window.innerWidth : window.innerWidth * 0.5;  // トップメニューの横サイズ
            mapWidth = Math.min(window.innerWidth, Math.max(350, mapWidth));
            if (typeof baselist !== "undefined") baselist.style.width = mapWidth + "px";
            if (this.sidebarSize === 3) return; // Preserve the hidden map viewport until restoration.
            const mapElement = document.getElementById("mapid");
            const topPane = document.getElementById("top-pane");
            const isWide = window.matchMedia('(min-width: 1080px)').matches;
            // モバイルでサイドバー表示中は、地図の基準サイズを画面全体ではなく
            // 実際の上段領域に合わせる。そうしないと bottom-left の画像一覧が
            // 下段リストの背面まで下がって見えなくなる。
            const mapHeight = !isWide && this.sidebarSize > 0 && topPane.clientHeight
                ? topPane.clientHeight : window.innerHeight;
            mapElement.style.height = mapHeight + "px";
            mapElement.style.width = window.innerWidth + "px";
            if (mapLibre?.map) mapLibre.map.resize();
        }
    }

    // 画像を表示させる
    // dom: 操作対象のDOM / acts: [{src: ImageURL,osmid: osmid}]
    setImages(dom, acts, loadingUrl, limits, onPhotoReady) {
        acts = acts.slice(0, Conf.thumbnail.limits);
        // 地図移動などで同じ一覧が渡された場合は、画像と遅延読み込み監視を維持する。
        const imageKey = JSON.stringify([
            loadingUrl, Conf.thumbnail.slideThumbWidth,
            acts.map(act => [act.src, act.osmid, act.title, act.activity?.id])
        ]);
        this.thumbnailReadyCallback = onPhotoReady;
        if (this.thumbnailDom === dom && this.thumbnailImageKey === imageKey) {
            if (!dom.querySelector("img")) dom.classList.add("d-none");
            this.notifyThumbnailReady();
            return;
        }
        this.disconnectImageObserver();
        this.thumbnailDom = dom;
        this.thumbnailImageKey = imageKey;
        this.thumbnailScrollHandler = () => this.notifyThumbnailReady();
        dom.addEventListener("scroll", this.thumbnailScrollHandler, { passive: true });
        dom.innerHTML = "";

        const loadImage = (image) => {
            const src = image.dataset.lazySrc;
            if (!src) return;
            delete image.dataset.lazySrc;
            if (src.slice(0, 5) == "File:") {
                getWikimedia()
                    .then((client) => client.queueGetWikiMediaImage(src, Conf.thumbnail.slideThumbWidth, image))
                    .then((result) => { if (!result) this.removeFailedThumbnail(image, "wikimedia-image-not-found"); })
                    .catch((error) => {
                        this.removeFailedThumbnail(image, "wikimedia-request-failed");
                        console.warn("Thumbnail Wikimedia load failed:", error);
                    });
            } else {
                const thumbnail = image.dataset.thumbnailUrl || src;
                if (typeof ActivityThumbnails === "undefined" || thumbnail === src) image.src = src;
                else ActivityThumbnails.resolve(thumbnail, src).then(value => { image.src = value; });
            }
        };

        if ("IntersectionObserver" in window) {
            this.imageObserver = new IntersectionObserver((entries, observer) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    observer.unobserve(entry.target);
                    loadImage(entry.target);
                });
            }, {
                root: dom,
                rootMargin: "0px 160px",
                threshold: 0.01
            });
        }

        acts.forEach((act) => {
            act.src.forEach((src) => {
                if (src !== "" && typeof src !== "undefined") {
                    let image = document.createElement("img");
                    image.loading = "lazy";
                    image.decoding = "async";
                    image.className = "slide";
                    image.dataset.thumbnailSource = src;
                    image.dataset.originalSrc = src;
                    if (typeof ActivityThumbnails !== "undefined") image.dataset.thumbnailUrl = ActivityThumbnails.forSource(act.activity, src);
                    image.setAttribute("osmid", act.osmid);
                    image.setAttribute("title", act.title);
                    image.addEventListener("error", () => this.removeFailedThumbnail(image), { once: true });
                    image.src = window.withAppAssetVersion(loadingUrl);
                    const placeholderSrc = image.src;
                    image.addEventListener("load", () => {
                        if ((image.currentSrc || image.src) === placeholderSrc || !image.naturalWidth) return;
                        image.dataset.thumbnailLoaded = "true";
                        requestAnimationFrame(() => this.notifyThumbnailReady());
                    });
                    const card = document.createElement("div");
                    card.className = "thumbnail-card";
                    const caption = document.createElement("span");
                    caption.className = "thumbnail-caption";
                    caption.textContent = act.title || "";
                    card.append(image, caption);
                    dom.append(card);
                    image.dataset.lazySrc = src;
                    if (this.imageObserver) this.imageObserver.observe(image);
                    else loadImage(image);
                }
            });
        });
    }

    removeFailedThumbnail(image, reason = "image-load-error") {
        if (image.dataset.thumbnailFailed === "true") return;
        image.dataset.thumbnailFailed = "true";
        console.log("サムネイル: 画像を取得できないため非表示にしました。", {
            src: image.dataset.thumbnailSource || image.currentSrc || image.src,
            osmid: image.getAttribute("osmid"),
            reason
        });
        const card = image.parentElement;
        const parent = card?.className === "thumbnail-card" ? card.parentElement : card;
        this.imageObserver?.unobserve(image);
        if (card?.className === "thumbnail-card") card.remove();
        else image.remove();
        // A late failure from an old strip must not hide its replacement.
        if (parent && parent === this.thumbnailDom && !parent.querySelector("img")) {
            parent.classList.add("d-none");
            if (typeof dummy !== "undefined") dummy.style.height = "0px";
        }
    }

    notifyThumbnailReady() {
        const dom = this.thumbnailDom;
        if (!dom || dom.classList.contains("d-none") || !this.thumbnailReadyCallback) return;
        const bounds = dom.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        const visiblePhoto = [...dom.querySelectorAll('img[data-thumbnail-loaded="true"]')].some(image => {
            const rect = image.getBoundingClientRect();
            return image.complete && image.naturalWidth > 0 && rect.width > 0 && rect.height > 0
                && rect.right > bounds.left && rect.left < bounds.right
                && rect.bottom > bounds.top && rect.top < bounds.bottom;
        });
        if (visiblePhoto) this.thumbnailReadyCallback();
    }

    disconnectImageObserver() {
        if (this.thumbnailDom && this.thumbnailScrollHandler) {
            this.thumbnailDom.removeEventListener("scroll", this.thumbnailScrollHandler);
        }
        this.thumbnailScrollHandler = null;
        if (typeof scrollHand !== "undefined") scrollHand.classList.add("d-none");
        // 非表示後の再表示では未ロード画像の監視も再開する。
        this.thumbnailImageKey = null;
        this.thumbnailDom = null;
        if (!this.imageObserver) return;
        this.imageObserver.disconnect();
        this.imageObserver = null;
    }

    // 指定したDOMを横スクロール対応にする
    // Mouse dragging for button strips; touch keeps the browser's native pan.
    enableHorizontalDrag(element) {
        if (!element) return;
        let start = null;
        let suppressClick = false;
        const finish = () => {
            start = null;
            element.classList.remove("is-dragging");
        };
        element.addEventListener("pointerdown", event => {
            suppressClick = false;
            if (event.pointerType !== "mouse" || event.button !== 0
                || element.scrollWidth <= element.clientWidth) return;
            start = { id: event.pointerId, x: event.clientX, scroll: element.scrollLeft, dragged: false };
        });
        element.addEventListener("pointermove", event => {
            if (!start || event.pointerId !== start.id) return;
            if (!(event.buttons & 1)) { finish(); return; }
            const delta = event.clientX - start.x;
            if (!start.dragged) {
                if (Math.abs(delta) < 6) return;
                start.dragged = true;
                element.setPointerCapture(event.pointerId);
                element.classList.add("is-dragging");
            }
            event.preventDefault();
            element.scrollLeft = start.scroll - delta;
        });
        element.addEventListener("pointerup", event => {
            if (!start || event.pointerId !== start.id) return;
            suppressClick = start.dragged;
            if (suppressClick) event.preventDefault();
            finish();
            if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
        });
        element.addEventListener("pointercancel", finish);
        element.addEventListener("lostpointercapture", finish);
        // Capture runs before the individual date button's selection handler.
        element.addEventListener("click", event => {
            if (suppressClick && event.detail !== 0) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
            suppressClick = false;
        }, true);
    }

    mouseDragScroll(element, callback) {
        let target;
        element.addEventListener("mousedown", function (evt) {
            console.log("down");
            evt.preventDefault();
            target = element;
            target.dataset.down = "true";
            target.dataset.move = "false";
            target.dataset.x = evt.clientX;
            target.dataset.scrollleft = target.scrollLeft;
            evt.stopPropagation();
        });
        document.addEventListener("mousemove", function (evt) {
            if (target != null && target.dataset.down == "true") {
                evt.preventDefault();
                let move_x = parseInt(target.dataset.x) - evt.clientX;
                if (Math.abs(move_x) > 2) {
                    target.dataset.move = "true";
                } else {
                    return;
                }
                target.scrollLeft = parseInt(target.dataset.scrollleft) + move_x;
                evt.stopPropagation();
            }
        });
        document.addEventListener("mouseup", function (evt) {
            if (target != null && target.dataset.down == "true") {
                target.dataset.down = "false";
                if (target.dataset.move !== "true") callback(evt.target);
                evt.stopPropagation();
            }
        });
    }

    // 画面中央にメッセージを表示し、3秒かけてフェードアウトする関数
    showMessage(text) {
        // 既存のメッセージ要素を削除（重複防止）
        const existing = document.querySelector(".fade-message");
        if (existing) existing.remove();

        // 新しいメッセージ要素を作成
        const msg = document.createElement("div");
        msg.className = "fade-message";
        msg.textContent = text;
        document.body.appendChild(msg);

        // 一瞬待ってからフェードアウト開始
        setTimeout(() => msg.classList.add("hide"), 1000);

        // 完全に消えたら要素を削除
        setTimeout(() => msg.remove(), 4000);
    }

    // 雪を降らせる / start: trueで開始、falseで停止
    fallsSnow(start) {
        const mapEl = document.getElementById('mapid');
        const canvas = document.getElementById('snow');

        if (!mapEl || !canvas) {
            console.warn('#mapid または #snow が見つかりません');
            return;
        }

        const ctx = canvas.getContext('2d');

        switch (start) {
            case true:
                if (winCont.snowAnimId !== null) {
                    cancelAnimationFrame(winCont.snowAnimId);
                    winCont.snowAnimId = null;
                }

                let snowWidth = 0;
                let snowHeight = 0;

                function resize() {
                    const dpr = window.devicePixelRatio || 1;
                    const rect = mapEl.getBoundingClientRect();

                    snowWidth = rect.width;
                    snowHeight = rect.height;

                    canvas.width = Math.floor(snowWidth * dpr);
                    canvas.height = Math.floor(snowHeight * dpr);

                    canvas.style.width = snowWidth + 'px';
                    canvas.style.height = snowHeight + 'px';

                    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                }

                // 多重登録防止
                if (winCont.snowResizeHandler) {
                    window.removeEventListener('resize', winCont.snowResizeHandler);
                }

                winCont.snowResizeHandler = resize;
                window.addEventListener('resize', winCont.snowResizeHandler);

                resize();

                const FLAKE_COUNT = 200;

                const flakes = Array.from({ length: FLAKE_COUNT }, () => ({
                    x: Math.random() * snowWidth,
                    y: Math.random() * snowHeight,
                    r: 1 + Math.random() * 2.5,
                    vx: -0.4 + Math.random() * 0.8,
                    vy: 0.8 + Math.random() * 1.8,
                    a: 0.3 + Math.random() * 0.5
                }));

                function drawSnow() {
                    ctx.clearRect(0, 0, snowWidth, snowHeight);

                    for (const f of flakes) {
                        f.x += f.vx;
                        f.y += f.vy;

                        if (f.y > snowHeight + 10) {
                            f.y = -10;
                            f.x = Math.random() * snowWidth;
                        }

                        if (f.x < -10) {
                            f.x = snowWidth + 10;
                        }

                        if (f.x > snowWidth + 10) {
                            f.x = -10;
                        }

                        ctx.globalAlpha = f.a;
                        ctx.beginPath();
                        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
                        ctx.fillStyle = '#ffffff';
                        ctx.fill();
                    }

                    ctx.globalAlpha = 1;
                    winCont.snowAnimId = requestAnimationFrame(drawSnow);
                }

                drawSnow();
                break;

            case false:
                if (winCont.snowAnimId !== null) {
                    cancelAnimationFrame(winCont.snowAnimId);
                    winCont.snowAnimId = null;
                }

                if (winCont.snowResizeHandler) {
                    window.removeEventListener('resize', winCont.snowResizeHandler);
                    winCont.snowResizeHandler = null;
                }

                ctx.clearRect(0, 0, canvas.width, canvas.height);
                break;
        }
    }

}
const winCont = new WinCont();

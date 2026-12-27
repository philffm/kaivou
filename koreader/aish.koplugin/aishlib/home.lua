--[[
The home screen of the plugin: what stands on it (reading, goals, highlights, drafts), its daily goals and opening it.
Moved out of main.lua; hub.lua counts, hubview.lua draws. Adds its methods to the plugin class.

    require("aishlib.home")(AISH, { shared = shared, notify = notify, AUTO_PAUSE = AUTO_PAUSE })
]]
local DataStorage = require("datastorage")
local DocSettings = require("docsettings")
local NetworkMgr = require("ui/network/manager")
local UIManager = require("ui/uimanager")
local lfs = require("libs/libkoreader-lfs")
local logger = require("logger")
local _ = require("gettext")
local T = require("ffi/util").template

return function(AISH, main)
local shared, notify, AUTO_PAUSE = main.shared, main.notify, main.AUTO_PAUSE

-- ── the home screen (aishlib/hub.lua, hubview.lua) ──────────────────────────
--- Today counts as a day of reading or writing. → whether anything changed
function AISH:markDay(words)
    local log, changed = require("aishlib.hub").mark(self.settings:readSetting("week"), os.date("%Y-%m-%d"), words)
    if changed then self.settings:saveSetting("week", log) end
    return changed
end

--- The daily goals: what goes into the ring is chosen part by part (not everyone writes on a reader), each with its number.
function AISH:setGoal(key, field, value)
    local goals = self.settings:readSetting("goals") or {}
    goals.on = goals.on or {}
    if field == "on" then goals.on[key] = value else goals[key] = value end
    self.settings:saveSetting("goals", goals); self:save()
end

local GOAL_NAMES = {
    minutes = { _("Count reading time"), _("Minutes a day: %1"), 240, 5 },
    highlights = { _("Count highlights"), _("Highlights a day: %1"), 30, 1 },
    words = { _("Count words written"), _("Words a day: %1"), 2000, 50 },
}

function AISH:pickGoal(key, after)
    local H = require("aishlib.hub")
    local name = GOAL_NAMES[key]
    UIManager:show(require("ui/widget/spinwidget"):new{
        title_text = _("Daily goals"), info_text = T(name[2], "…"),
        value = H.target(self.settings:readSetting("goals"), key), value_min = 1, value_max = name[3], value_step = name[4], default_value = H.GOALS[key],
        callback = function(spin) self:setGoal(key, "number", spin.value); if after then after() end end,
    })
end

function AISH:goalEntries()
    local H = require("aishlib.hub")
    local out = {}
    for __, key in ipairs(H.PARTS) do
        local function on() return H.counts(self.settings:readSetting("goals"), key) end
        out[#out + 1] = { text = GOAL_NAMES[key][1], checked_func = on, callback = function() self:setGoal(key, "on", not on()) end }
        out[#out + 1] = {
            text_func = function() return T(GOAL_NAMES[key][2], H.target(self.settings:readSetting("goals"), key)) end,
            enabled_func = on, keep_menu_open = true, separator = true,
            callback = function(touchmenu) self:pickGoal(key, function() if touchmenu then touchmenu:updateItems() end end) end,
        }
    end
    return out
end

--- The same from the home screen: tap the ring. One row a part: in or out, and its number.
function AISH:editGoals(after)
    local H = require("aishlib.hub")
    local ButtonDialog = require("ui/widget/buttondialog")
    local dialog
    local function again() UIManager:close(dialog); if after then after() end; self:editGoals(after) end
    local rows = {}
    for __, key in ipairs(H.PARTS) do
        local saved = self.settings:readSetting("goals")
        local on = H.counts(saved, key)
        rows[#rows + 1] = {
            { text = (on and "☑ " or "☐ ") .. GOAL_NAMES[key][1], callback = function() self:setGoal(key, "on", not on); again() end },
            { text = T(GOAL_NAMES[key][2], H.target(saved, key)), enabled = on, callback = function() UIManager:close(dialog); self:pickGoal(key, function() if after then after() end; self:editGoals(after) end) end },
        }
    end
    dialog = ButtonDialog:new{ title = _("Daily goals"), title_align = "center", buttons = rows }
    UIManager:show(dialog)
end

function AISH:openFile(file)
    if self.ui.document then
        if self.ui.document.file ~= file then self.ui:switchDocument(file) end
    else require("apps/reader/readerui"):showReader(file) end
end

--- What to go on reading: the latest book or article in KOReader's history that is not finished, else the newest unread.
function AISH:continueModel(lib)
    local H = require("aishlib.hub")
    local history = require("readhistory")
    pcall(function() history:reload() end)
    local open = self.ui.document and self.ui.document.file
    local function settingsOf(file)
        if file == open and self.ui.doc_settings then return self.ui.doc_settings end
        if DocSettings:hasSidecarFile(file) then return DocSettings:open(file) end
    end
    local file, pct = H.continueFile(history.hist, function(f)
        if lfs.attributes(f, "mode") ~= "file" then return nil end
        local ds = settingsOf(f)
        if not ds then return nil end
        local p = tonumber(ds:readSetting("percent_finished")) or 0
        if f == open then
            pcall(function() p = self.ui.document:getCurrentPage() / self.ui.document:getPageCount() end)
        end
        local summary = ds:readSetting("summary")
        return p, type(summary) == "table" and summary.status == "complete"
    end)
    local label = _("Continue")
    if not file then file, pct, label = self:newestUnread(), 0, _("Read next") end
    if not file then return nil end
    local id = lib.articleOfFile(file)
    local art = id and lib.article(id)
    local c
    if art then c = H.article(art.values)
    else
        local ds = settingsOf(file)
        c = H.book(file, ds and ds:readSetting("doc_props"))
    end
    c.file, c.percent, c.label = file, pct, label
    if c.source == "" then c.source = art and _("Article") or _("Book") end
    local ok, cover = pcall(function()
        return require("apps/filemanager/filemanagerbookinfo"):getCoverImage(file == open and self.ui.document or nil, file)
    end)
    if ok then c.cover = cover end
    return c
end

--- Where a highlight is from: its file on this reader (nil when it is not here) and what to call it.
function AISH:highlightSource(lib, h)
    if h.bookId then
        local link = (lib.books.links[h.bookId] or {})[h.id]
        local file = link and link.file
        if file and lfs.attributes(file, "mode") ~= "file" then file = nil end
        return file, h.title or _("Book")
    end
    local id = lib.articleOfPage(h.url)
    if not id then return nil, _("Your highlight") end
    local art = lib.article(id)
    local st = lib.state[id]
    local file = st and lfs.attributes(st.file, "mode") == "file" and st.file or nil
    return file, art and require("aishlib.hub").article(art.values).title or _("Article")
end

function AISH:openHighlight(file)
    if file then self:openFile(file) else notify(_("The source of this highlight is not on this reader."), 3) end
end

--- A new draft that starts with the highlight as a quotation.
function AISH:writeAbout(h, source, after)
    self:editDraft(nil, nil, after, "> " .. h.text .. "\n> — " .. source .. "\n\n")
end

--- Reading time per day since `from` from KOReader's statistics (opened read-only), or nil when they are off or not there.
function AISH:readingByDay(from)
    local st = G_reader_settings and G_reader_settings:readSetting("statistics")
    if type(st) == "table" and st.is_enabled == false then return nil end
    local path = DataStorage:getSettingsDir() .. "/" .. require("aishlib.stats").FILE
    if lfs.attributes(path, "mode") ~= "file" then return nil end
    local ok, res = pcall(function()
        local conn = require("lua-ljsqlite3/init").open(path, "ro")
        local ok2, rows = pcall(function() return require("aishlib.stats").perDay(function(sql) return conn:exec(sql) end, from) end)
        pcall(conn.close, conn)
        if not ok2 then error(rows) end
        return rows
    end)
    if not ok then logger.warn("Kaivou: statistics not read", res) end
    return ok and res or nil
end

function AISH:homeModel(tab)
    local H = require("aishlib.hub")
    local json = require("aishlib.json")
    local lib = self:library()
    local today = os.date("%Y-%m-%d")
    local reading = self:readingByDay(os.time() - 63 * 86400)
    -- the days read on the phone, the browser and other readers count too
    if reading then reading = H.addOthers(reading, lib.otherActivity()) end
    local days, active, words, seconds = H.week(self.settings:readSetting("week"), today, reading)
    local letters = { _("Mo"), _("Tu"), _("We"), _("Th"), _("Fr"), _("Sa"), _("Su") }
    local log, goals = self.settings:readSetting("week"), H.goals(self.settings:readSetting("goals"))
    local marks = H.marksByDay(H.highlights(lib))
    for __, d in ipairs(days) do d.letter, d.ring = letters[d.weekday], H.ring(d.day, log, reading, marks, goals) end
    local streak = H.streak(today, log, reading, marks, goals)
    local battery
    pcall(function() battery = require("device"):getPowerDevice():getCapacity() .. " %" end)
    local quote = H.quote(lib, math.random)
    if quote then
        local file, source = self:highlightSource(lib, quote)
        quote.file, quote.source = file, source
    end
    local function exists(f) return lfs.attributes(f, "mode") == "file" end
    local o = {
        tab = tab, date = os.date("%a %d %B"), battery = battery, continue = self:continueModel(lib), quote = quote,
        week = { days = days, streak = streak,
            label = reading and T(_("%1 days · %2 read"), active, H.duration(seconds)) or T(_("%1 days · %2 words"), active, words) },
    }
    function o.readFiles(kind)
        local out = {}
        if kind == 1 then
            for __, f in ipairs(self:inboxFiles()) do if exists(f) then out[#out + 1] = f end end
        elseif kind == 2 then
            local list = {}
            for key, e in pairs(lib.index) do
                local id = e.type == "article" and not e.deleted and e.fav and key:match("^article:(.+)$")
                local st = id and lib.state[id]
                if st and exists(st.file) then list[#list + 1] = { file = st.file, ts = e.ts or "" } end
            end
            table.sort(list, function(a, b) return a.ts > b.ts end)
            for i, it in ipairs(list) do out[i] = it.file end
        else
            for __, f in ipairs(self:otherBooks(lib)) do if exists(f) then out[#out + 1] = f end end
        end
        return out
    end
    function o.readCounts()
        local files = {}
        for kind = 1, 3 do files[kind] = #o.readFiles(kind) end
        return { inbox = files[1], fav = files[2], books = files[3] }
    end
    function o.describeFile(file)
        local id = lib.articleOfFile(file)
        local art = id and lib.article(id)
        local ds = DocSettings:hasSidecarFile(file) and DocSettings:open(file) or nil
        local pct = ds and tonumber(ds:readSetting("percent_finished")) or 0
        local r
        if art then
            r = H.article(art.values)
            r.meta = tostring(json.val(art.values.timestamp) or ""):match("^%d%d%d%d%-%d%d%-%d%d") or ""
        else
            r = H.book(file, ds and ds:readSetting("doc_props"))
            r.meta = _("Book")
        end
        r.status = pct >= 0.9 and _("Done") or pct > 0 and (math.floor(pct * 100 + 0.5) .. " %") or _("New")
        return r
    end
    function o.cover(file) return require("apps/filemanager/filemanagerbookinfo"):getCoverImage(nil, file) end
    function o.writeInfo()
        local d = self:deskModel()
        local list = self:drafts(lib).list()
        local recent = {}
        for i = 2, math.min(#list, 4) do recent[#recent + 1] = { id = list[i].id, title = list[i].title, meta = tostring(list[i].at or ""):match("^%d%d%d%d%-%d%d%-%d%d") or "" } end
        return { greeting = d.greeting, stats = d.stats, draft = d.draft, recent = recent, total = #list }
    end
    local marks
    function o.marksList(kind)
        marks = marks or H.highlights(lib, 300)
        if kind == 1 then return marks end
        local out = {}
        for __, h in ipairs(marks) do if (kind == 3) == (h.bookId ~= nil) then out[#out + 1] = h end end
        return out
    end
    function o.describeMark(h)
        local file, source = self:highlightSource(lib, h)
        return { file = file, source = source, kind = h.bookId and _("Book") or _("Article"), date = tostring(h.time):match("^%d%d%d%d%-%d%d%-%d%d") or "" }
    end
    return o
end

--- The home screen, on the pane `tab` ("today" · "read" · "write" · "marks").
--- How current the library is, for the head of the home screen.
function AISH:syncStatus()
    if shared.syncing or self.home_pending then return _("Syncing…") end
    local last = self.settings:readSetting("last_sync")
    local text
    if shared.failed and os.time() - shared.failed < AUTO_PAUSE then text = _("The last sync did not get through")
    elseif not last or not last.time then text = _("Not synced yet")
    else
        local s = math.max(0, os.time() - last.time)
        text = s < 60 and _("Synced just now") or s < 3600 and T(_("Synced %1 min ago"), math.floor(s / 60))
            or s < 86400 and T(_("Synced %1 h ago"), math.floor(s / 3600)) or T(_("Synced %1"), os.date("%Y-%m-%d", last.time))
    end
    if not NetworkMgr:isOnline() then text = text .. " · " .. _("Wi-Fi off") end
    return text
end

--- Opening the home screen brings the library up to date when that is due and Wi-Fi is on (it never switches Wi-Fi on).
function AISH:homeSync()
    if not self:autoSyncDue() then return end
    self.home_pending = true
    if shared.home then shared.home:refresh() end   -- "Syncing…" is on the screen before the reader is held
    UIManager:scheduleIn(1, function()
        self.home_pending = nil
        self:autoSync()
        if not shared.syncing and shared.home then shared.home:refresh() end
    end)
end

function AISH:onAishShowHome(tab)
    if not self:isConnected() then notify(_("Connect the Kaivou library first."), 3); return true end
    if self:isLocked() then self:showLock(function() self:onAishShowHome(tab) end); return true end
    local ok, err = pcall(function()
        local o = self:homeModel(type(tab) == "string" and tab or nil)
        local function back(pane) return function() self:onAishShowHome(pane) end end
        o.open = function(file) self:openFile(file) end
        o.openSource = function(file) self:openHighlight(file) end
        o.about = function(h, source) self:writeAbout(h, source, back("marks")) end
        o.newDraft = function() self:editDraft(nil, nil, back("write")) end
        o.resume = function(id) self:editDraft(id, nil, back("write")) end
        o.drafts = function() self:showDraftList(back("write")) end
        o.sync = function() self:syncNow() end
        o.editGoals = function() self:editGoals(function() if shared.home then shared.home:refresh() end end) end
        o.status = function() return self:syncStatus() end
        o.reload = function()   -- after a sync: the same screen with new data
            local fresh = self:homeModel(nil)
            for k in pairs(o) do if type(o[k]) == "function" and k ~= "reload" then fresh[k] = fresh[k] or o[k] end end
            fresh.reload = o.reload
            return fresh
        end
        o.onClose = function() shared.home = nil end
        o.busy = function(fn) return self:interruptSync(fn) end
        o.menu = function()   -- KOReader's own top menu, above the home screen
            local function show() if self.ui.menu and self.ui.menu.onShowMenu then self.ui.menu:onShowMenu() end end
            if not self:interruptSync(show) then show() end
        end
        shared.home = require("aishlib.hubview").show(o)
        self:homeSync()
    end)
    if not ok then logger.err("Kaivou: home screen failed", err); notify(_("The home screen could not be opened."), 3) end
    return true
end

end

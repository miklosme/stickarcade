-- Render the open music project's loop: the full mix and one stem per top-level track.
--
-- Run through the reaper MCP server: script_run("stickarcade/render-stems.lua"). The project must
-- be saved as reaper/music/<track>/<track>.RPP and have a region named "loop" (the bars to keep:
-- the score plays one extra loop before it, so delay and reverb tails from the loop's end are
-- already sounding at its start, and the rendered loop joins without a gap).
--
-- Writes 48 kHz 24-bit WAVs to .cache/music/<track>/: mix.wav and <stem>.wav, named after each
-- top-level track (a folder track renders with its children). Then `bun run music:stems <track>`
-- encodes them for the game.

local function result(msg) reaper.SetExtState("reaper_mcp_script_result", "last_result", msg, false) end

local _, projfile = reaper.EnumProjects(-1, "")
local name = projfile:match("reaper/music/([^/]+)/[^/]+%.[Rr][Pp][Pp]$")
if not name then return result("error: project is not saved as reaper/music/<track>/<track>.RPP: " .. projfile) end
local root = projfile:match("^(.*)/reaper/music/")
local outdir = root .. "/.cache/music/" .. name

local loopStart, loopEnd
for i = 0, reaper.CountProjectMarkers(0) - 1 do
  local _, isrgn, pos, rgnend, rname = reaper.EnumProjectMarkers(i)
  if isrgn and rname == "loop" then loopStart, loopEnd = pos, rgnend end
end
if not loopStart then return result("error: no region named \"loop\"") end

-- Clear the old renders first: REAPER asks before overwriting, and on the headless display
-- nobody can answer.
reaper.RecursiveCreateDirectory(outdir, 0)
local i = 0
while true do
  local f = reaper.EnumerateFiles(outdir, i)
  if not f then break end
  if f:match("%.wav$") then os.remove(outdir .. "/" .. f) else i = i + 1 end
end

local function set(key, v) reaper.GetSetProjectInfo(0, key, v, true) end
local function sets(key, v) reaper.GetSetProjectInfo_String(0, key, v, true) end
set("RENDER_BOUNDSFLAG", 0)
set("RENDER_STARTPOS", loopStart)
set("RENDER_ENDPOS", loopEnd)
set("RENDER_SRATE", 48000)
set("RENDER_CHANNELS", 2)
set("RENDER_TAILFLAG", 0)
sets("RENDER_FORMAT", "ZXZhdxgAAQ==") -- WAV, 24-bit
sets("RENDER_FILE", outdir)

-- the mix
set("RENDER_SETTINGS", 0)
sets("RENDER_PATTERN", "mix")
reaper.Main_OnCommand(42230, 0) -- render, using the most recent settings, auto-close the dialog

-- the stems: every top-level track
local stems = {}
reaper.Main_OnCommand(40297, 0) -- unselect all tracks
local depth = 0
for i = 0, reaper.CountTracks(0) - 1 do
  local tr = reaper.GetTrack(0, i)
  -- a top-level track is a stem, unless it doesn't reach the master (a helper track)
  if depth == 0 and reaper.GetMediaTrackInfo_Value(tr, "B_MAINSEND") == 1 then
    reaper.SetTrackSelected(tr, true)
    local _, tname = reaper.GetTrackName(tr)
    stems[#stems + 1] = tname
  end
  depth = depth + reaper.GetMediaTrackInfo_Value(tr, "I_FOLDERDEPTH")
end
set("RENDER_SETTINGS", 3) -- stems only, of the selected tracks
sets("RENDER_PATTERN", "$track")
reaper.Main_OnCommand(42230, 0)
reaper.Main_OnCommand(40297, 0)

result(string.format("rendered %s: mix + %s (%.3f s) to %s", name, table.concat(stems, ", "), loopEnd - loopStart, outdir))

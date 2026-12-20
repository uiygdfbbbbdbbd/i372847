/* Videos (shared YouTube links) and Movies (public domain films from the Internet Archive). */
(function () {
  "use strict";
  var I = window.I3, $ = I.$, el = I.el, esc = I.esc;

  function ytId(s) {
    var m = String(s || "").match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
    return m ? m[1] : /^[A-Za-z0-9_-]{11}$/.test(String(s || "").trim()) ? String(s).trim() : null;
  }
  // "Not loading?" line under a player: open it in a new tab, or read why it may be black
  function nlLink(m, url) {
    var d = document.createElement("div"); d.className = "nl-help";
    d.innerHTML = 'Black screen? <a target="_blank" rel="noopener">Open in new tab</a> · <a href="#" class="nl-why">Why is it black?</a>';
    d.querySelector("a").href = url;
    d.querySelector(".nl-why").onclick = function (e) { e.preventDefault(); I.loadHelp(url); };
    m.body.appendChild(d);
  }
  function ytPlayer(id, title, extra) {
    var m = I.modal({ title: "", cls: "xwide", body: '<div class="vplayer"><iframe allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div><div style="font-size:18px;font-weight:700;margin-top:10px" id="vp-t"></div><div id="vp-x"></div>' });
    try { $("iframe", m.body).src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0"; } catch (e) { I.toast("This device blocked the video from loading: " + (e && e.message || e), true); }
    $("#vp-t", m.body).textContent = title || "";
    nlLink(m, "https://www.youtube.com/watch?v=" + id);
    var vb = el('<div class="row" style="margin-top:8px;gap:8px"><a class="btn" target="_blank" rel="noopener">▶ Watch on YouTube</a><button class="btn" data-k="copy">Copy link</button><span class="muted small">YouTube videos can\'t be downloaded here. YouTube\'s own app can save them for offline.</span></div>');
    $("a", vb).href = "https://www.youtube.com/watch?v=" + id;
    $("[data-k=copy]", vb).onclick = function () { I.copyText("https://www.youtube.com/watch?v=" + id); };
    m.body.appendChild(vb);
    if (extra) extra($("#vp-x", m.body), m);
    return m;
  }

  // ---------- Videos ----------
  var vSort = "new", vBuilt = false, vids = [];
  function buildVideos() {
    if (!vBuilt) {
      vBuilt = true;
      $("#page-videos").innerHTML = '<div class="pg"><h2>Videos</h2><p class="sub">Videos people on the site shared from YouTube. Paste a YouTube link to watch it here or share it with everyone.</p>' +
        '<div class="row"><input class="field" id="v-url" placeholder="Paste a YouTube link" style="max-width:420px"><input class="field" id="v-title" maxlength="100" placeholder="Title (for sharing)" style="max-width:260px">' +
        '<button class="btn" id="v-watch">Watch</button><button class="btn pri" id="v-share">Share</button></div>' +
        '<div class="chipbar" id="v-sort"><button class="chip on" data-s="new">Newest</button><button class="chip" data-s="top">Most liked</button></div>' +
        '<div class="vgrid" id="v-grid"><div class="muted">Loading…</div></div></div>';
      $("#v-watch").onclick = function () { var id = ytId($("#v-url").value); if (!id) return I.toast("That isn't a YouTube link.", true); ytPlayer(id, $("#v-title").value); };
      $("#v-share").onclick = function () {
        var u = $("#v-url").value.trim(); if (!ytId(u)) return I.toast("Paste a YouTube link first.", true);
        I.needAuth("Sign in to share videos.").then(function (me) {
          if (!me) return;
          I.api("/api/videos", { body: { url: u, title: $("#v-title").value.trim() } }).then(function (j) {
            $("#v-url").value = ""; $("#v-title").value = ""; vids = j.videos || []; vSort = "new"; paintSort(); renderVids(); I.toast("Shared. Thanks!");
          }).catch(function (e) { I.toast(e.message, true); });
        });
      };
      $("#v-sort").onclick = function (e) { var b = e.target.closest("[data-s]"); if (!b) return; vSort = b.dataset.s; paintSort(); loadVids(); };
    }
    loadVids();
  }
  function paintSort() { $("#v-sort").querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", x.dataset.s === vSort); }); }
  function loadVids() {
    I.api("/api/videos" + (vSort === "top" ? "?sort=top" : ""), { auth: false }).then(function (j) { vids = j.videos || []; renderVids(); })
      .catch(function () { $("#v-grid").innerHTML = '<div class="muted">Videos could not load.</div>'; });
  }
  function renderVids() {
    var g = $("#v-grid"); g.innerHTML = "";
    if (!vids.length) { g.innerHTML = '<div class="muted">No videos yet. Share the first one above.</div>'; return; }
    vids.forEach(function (v) {
      var c = el('<div class="vcard"><div class="vt" style="background-image:url(\'https://i.ytimg.com/vi/' + esc(v.yt) + '/hqdefault.jpg\')"><span class="yr">▶</span></div><div class="vn"></div><div class="vm"></div></div>');
      $(".vn", c).textContent = v.title; $(".vm", c).textContent = "shared by " + (v.by || "someone") + " · " + I.ago(v.ts) + " · ❤ " + v.likes;
      c.onclick = function () {
        ytPlayer(v.yt, v.title, function (box, m) {
          box.innerHTML = '<div class="row" style="margin-top:8px"><span class="muted grow"></span><button class="btn" id="vl">❤ Like</button><button class="btn" id="vs">Copy YouTube link</button></div>';
          $(".muted", box).textContent = "Shared by " + (v.by || "someone") + " · " + I.ago(v.ts) + " · " + v.likes + " likes";
          var me = I.me();
          if (me && (me.name === v.by || me.role === "owner" || me.role === "admin")) {
            var d = el('<button class="btn red">Remove</button>');
            d.onclick = function () { I.api("/api/videos/delete", { body: { id: v.id } }).then(function () { m.close(); loadVids(); I.toast("Removed"); }).catch(function (e) { I.toast(e.message, true); }); };
            $(".row", box).appendChild(d);
          }
          $("#vl", box).onclick = function () { I.needAuth("Sign in to like videos.").then(function (me) { if (me) I.api("/api/videos/like", { body: { id: v.id } }).then(function () { I.toast("Thanks!"); loadVids(); }).catch(function (e) { I.toast(e.message, true); }); }); };
          $("#vs", box).onclick = function () { var u = "https://youtu.be/" + v.yt; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { I.toast("Link copied"); }, function () { I.prompt("YouTube link", "", u); }); };
        });
      };
      g.appendChild(c);
    });
  }
  I.onPage("videos", buildVideos);

  // ---------- Movies ----------
  // Public domain feature films hosted by the Internet Archive (archive.org). Identifiers checked on Dec 18, 2026.
  var MOVIES = [
    ["his_girl_friday", "His Girl Friday", 1940, "Comedy"], ["TheFlyingDeuces", "The Flying Deuces (Laurel & Hardy)", 1939, "Comedy"],
    ["my_favorite_brunette", "My Favorite Brunette", 1947, "Comedy"], ["charlie_chaplin_film_fest", "Charlie Chaplin Festival", 1938, "Comedy"],
    ["CC_1916_10_02_ThePawnshop", "The Pawnshop (Chaplin)", 1916, "Comedy"], ["CC_1916_09_04_TheCount", "The Count (Chaplin)", 1916, "Comedy"],
    ["3stooges", "Three Stooges Episodes", 0, "Comedy"], ["The_General_Buster_Keaton", "The General (Buster Keaton)", 1926, "Comedy"],
    ["SteamboatBillJr", "Steamboat Bill, Jr.", 1928, "Comedy"],
    ["gullivers_travels1939", "Gulliver's Travels", 1939, "Animation & family"], ["Sita_Sings_the_Blues", "Sita Sings the Blues", 2008, "Animation & family"],
    ["The_Pied_Piper_of_Hamelin", "The Pied Piper of Hamelin", 1957, "Animation & family"], ["little_princess", "The Little Princess", 1939, "Animation & family"],
    ["JungleBook", "Jungle Book", 1942, "Adventure"], ["20000LeaguesUndertheSea", "20,000 Leagues Under the Sea", 1916, "Adventure"],
    ["lost_world", "The Lost World", 1925, "Adventure"], ["tarzans_revenge", "Tarzan's Revenge", 1938, "Adventure"], ["iron_mask", "The Iron Mask", 1929, "Adventure"],
    ["new_adventures_of_tarzan", "New Adventures of Tarzan", 1935, "Adventure"], ["mclintok_widescreen", "McLintock!", 1963, "Adventure"],
    ["Killers_from_space", "Killers from Space", 1954, "Sci-fi"], ["teenagers_from_outerspace", "Teenagers from Outer Space", 1959, "Sci-fi"],
    ["Cosmos_War_of_the_Planets", "Cosmos: War of the Planets", 1977, "Sci-fi"], ["VoyagetothePlanetofPrehistoricWomen", "Voyage to the Planet of Prehistoric Women", 1967, "Sci-fi"],
    ["house_on_haunted_hill_ipod", "House on Haunted Hill", 1959, "Horror"], ["night_of_the_living_dead_dvd", "Night of the Living Dead", 1968, "Horror"],
    ["Nosferatu_DVD_quality", "Nosferatu", 1922, "Horror"], ["ThePhantomoftheOpera", "The Phantom of the Opera", 1925, "Horror"],
    ["CarnivalofSouls", "Carnival of Souls", 1962, "Horror"], ["TheLittleShopOfHorrors1960", "The Little Shop of Horrors", 1960, "Horror"],
    ["TheTerror", "The Terror", 1963, "Horror"], ["Horror_Express", "Horror Express", 1973, "Horror"], ["TheGhoul", "The Ghoul", 1933, "Horror"],
    ["DasKabinettdesDoktorCaligariTheCabinetofDrCaligari", "The Cabinet of Dr. Caligari", 1919, "Horror"],
    ["dressed_to_kill", "Sherlock Holmes: Dressed to Kill", 1946, "Mystery & thriller"], ["secret_weapon", "Sherlock Holmes and the Secret Weapon", 1943, "Mystery & thriller"],
    ["TheStranger_0", "The Stranger", 1946, "Mystery & thriller"], ["suddenly", "Suddenly", 1954, "Mystery & thriller"], ["Detour", "Detour", 1945, "Mystery & thriller"],
    ["doa_ipod", "D.O.A.", 1950, "Mystery & thriller"], ["ScarletStreet", "Scarlet Street", 1945, "Mystery & thriller"], ["impact", "Impact", 1949, "Mystery & thriller"],
    ["Quicksand_clear", "Quicksand", 1950, "Mystery & thriller"],
    ["meet_john_doe", "Meet John Doe", 1941, "Drama"], ["royal_wedding", "Royal Wedding", 1951, "Drama"], ["Cyrano_DeBergerac", "Cyrano de Bergerac", 1950, "Drama"],
    ["GreatExpectations1946", "Great Expectations", 1946, "Drama"], ["AsYouLikeIt1936", "As You Like It", 1936, "Drama"], ["BattleshipPotemkin", "Battleship Potemkin", 1925, "Drama"],
    ["abraham_lincoln", "Abraham Lincoln", 1930, "Drama"],
    // added Dec 20, 2026 from the Internet Archive's public domain feature films
    ["CC_1916_05_15_TheFloorwalker", "The Floorwalker (Chaplin)", 1916, "Comedy"], ["CC_1916_12_04_TheRink", "The Rink (Chaplin)", 1916, "Comedy"],
    ["CC_1917_04_16_TheCure", "The Cure (Chaplin)", 1917, "Comedy"], ["CC_1916_08_07_One_A_M", "One A.M. (Chaplin)", 1916, "Comedy"],
    ["AfricaScreams", "Africa Screams (Abbott & Costello)", 1949, "Comedy"], ["disorder_in_the_court", "Disorder in the Court (Three Stooges)", 1936, "Comedy"],
    ["sing_a_song_of_six_pants", "Sing a Song of Six Pants (Three Stooges)", 1947, "Comedy"], ["AtWarWithTheArmy", "At War with the Army (Martin & Lewis)", 1950, "Comedy"],
    ["MyManGodfrey1936", "My Man Godfrey", 1936, "Comedy"], ["BeatTheDevil1953", "Beat the Devil", 1953, "Comedy"], ["behave_yourself_ipod", "Behave Yourself", 1951, "Comedy"],
    ["private_snuffy_smith", "Private Snuffy Smith", 1942, "Comedy"], ["mr_robinson_crusoe", "Mr. Robinson Crusoe", 1932, "Comedy"],
    ["cco_jackandthebeanstalk", "Jack and the Beanstalk (Abbott & Costello)", 1952, "Animation & family"],
    ["angel_and_the_badman", "Angel and the Badman (John Wayne)", 1947, "Adventure"], ["SagebrushTrail", "Sagebrush Trail (John Wayne)", 1933, "Adventure"],
    ["TheLuckyTexan", "The Lucky Texan (John Wayne)", 1934, "Adventure"], ["WarOfTheWildcats-JohnWayne1943", "War of the Wildcats (John Wayne)", 1943, "Adventure"],
    ["Santa_Fe_Trail_movie", "Santa Fe Trail", 1940, "Adventure"], ["CaptainKidd_", "Captain Kidd", 1945, "Adventure"], ["cco_swordoflancelot", "Sword of Lancelot", 1963, "Adventure"],
    ["amazing_adventure", "The Amazing Adventure", 1936, "Adventure"],
    ["FirstSpaceshipOnVenusMPEG", "First Spaceship on Venus", 1960, "Sci-fi"], ["Phantom_Planet", "The Phantom Planet", 1961, "Sci-fi"],
    ["Assignment_Outer_Space", "Assignment Outer Space", 1960, "Sci-fi"], ["planet_outlaws_ipod", "Planet Outlaws", 1953, "Sci-fi"],
    ["ThePhantomCreeps", "The Phantom Creeps", 1939, "Sci-fi"], ["WarOfTheRobots", "War of the Robots", 1978, "Sci-fi"],
    ["white_zombie", "White Zombie", 1932, "Horror"], ["Horror_Hotel", "Horror Hotel", 1960, "Horror"], ["ABucketofBlood", "A Bucket of Blood", 1959, "Horror"],
    ["the_gorilla", "The Gorilla", 1939, "Horror"], ["cco_attackofthegiantleeches", "Attack of the Giant Leeches", 1959, "Horror"],
    ["TheMostDangerousGame", "The Most Dangerous Game", 1932, "Mystery & thriller"], ["Hitchcock_Secret_Agent", "Secret Agent (Hitchcock)", 1936, "Mystery & thriller"],
    ["YoungandInnocentTheGirlWasYoung", "Young and Innocent (Hitchcock)", 1937, "Mystery & thriller"], ["Hitch_Hiker", "The Hitch-Hiker", 1953, "Mystery & thriller"],
    ["Please_Murder_Me_movie", "Please Murder Me", 1956, "Mystery & thriller"], ["Inner_Sanctum_movie", "Inner Sanctum", 1948, "Mystery & thriller"],
    ["TheRedHouse", "The Red House", 1947, "Mystery & thriller"], ["BloodontheSun", "Blood on the Sun", 1945, "Mystery & thriller"],
    ["Saint_Louis_Bank_Robbery", "The Saint Louis Bank Robbery", 1959, "Mystery & thriller"], ["BehindGreenLights_high_Q_mp4", "Behind Green Lights", 1946, "Mystery & thriller"],
    ["penny_serenade", "Penny Serenade", 1941, "Drama"], ["AStarIsBorn", "A Star Is Born", 1937, "Drama"], ["Kilimanjaro", "The Snows of Kilimanjaro", 1952, "Drama"],
    ["angel_on_my_shoulder", "Angel on My Shoulder", 1946, "Drama"], ["Intolerance", "Intolerance", 1916, "Drama"],
    ["BerlinSymphonyofaGreatCity", "Berlin: Symphony of a Great City", 1927, "Drama"], ["ChelovekskinoapparatomManWithAMovieCamera", "Man with a Movie Camera", 1929, "Drama"]
  ];
  var GENRES = ["All", "Comedy", "Animation & family", "Adventure", "Sci-fi", "Horror", "Mystery & thriller", "Drama"];
  var mBuilt = false, genre = "All";
  // Words that keep adult or upsetting titles out of the live search results.
  var BLOCK = /\b(sex|nud|naked|erotic|porn|strip|burlesque|teaserama|madness|exploitation|nazi|camp|lust|sin|vice|reefer|drug|gore|grindhouse)/i;
  // Where you stopped in each movie (simple player and watch parties). Kept in this browser.
  function resumes() { return I.lsj("i3mres", {}); }
  function resumeAt(id) { var r = resumes()[id]; return r && r.t > 30 && (!r.d || r.t < r.d - Math.min(60, r.d * 0.1)) ? r : null; }
  function trackResume(v, id, title, year, autoSeek) {
    var lastSave = 0;
    v.addEventListener("loadedmetadata", function () {
      var r = resumeAt(id);
      if (autoSeek && r && r.t < (v.duration || 1e9) - Math.min(30, (v.duration || 1e9) * 0.05)) { try { v.currentTime = r.t; I.toast("Picked up where you left off (" + clockT(r.t) + ")"); } catch (e) {} }
    });
    v.addEventListener("timeupdate", function () {
      if (Date.now() - lastSave < 4000 || !v.duration) return; lastSave = Date.now();
      var all = resumes(); all[id] = { t: Math.floor(v.currentTime), d: Math.floor(v.duration), n: title, y: year || "", at: Date.now() };
      var ks = Object.keys(all).sort(function (a, b) { return all[b].at - all[a].at; }); if (ks.length > 40) ks.slice(40).forEach(function (k) { delete all[k]; });
      I.ls("i3mres", JSON.stringify(all));
    });
  }
  function clockT(t) { t = Math.floor(t || 0); var h = Math.floor(t / 3600), mn = Math.floor(t / 60) % 60, sc = t % 60; return (h ? h + ":" + (mn < 10 ? "0" : "") : "") + mn + ":" + (sc < 10 ? "0" : "") + sc; }
  function movieCard(id, title, year) {
    var c = el('<div class="vcard"><div class="vt" style="background-image:url(\'https://archive.org/services/img/' + encodeURIComponent(id) + '\');background-size:contain;background-color:#000">' + (year ? '<span class="yr">' + esc(year) + "</span>" : "") + '</div><div class="vn"></div></div>');
    $(".vn", c).textContent = title;
    var rs = resumeAt(id); if (rs && rs.d) { var bar = el('<div class="mres"><i></i></div>'); bar.firstChild.style.width = Math.round(rs.t / rs.d * 100) + "%"; $(".vt", c).style.position = "relative"; $(".vt", c).appendChild(bar); }
    c.onclick = function () { theater(id, title, year); };
    return c;
  }
  function theater(id, title, year) {
    var m = I.modal({ title: "", cls: "xwide", body: '<div class="vplayer"><iframe allow="fullscreen" allowfullscreen webkitallowfullscreen mozallowfullscreen></iframe></div>' +
      '<div class="row" style="margin-top:10px"><div class="grow"><div style="font-size:20px;font-weight:700" id="th-t"></div><div class="muted small">Public domain film from the Internet Archive. Press play, then the fullscreen button in the player.</div></div>' +
      '<button class="btn" id="th-wp" title="Watch this movie in sync with friends">👥 Watch together</button><button class="btn" id="th-sp" title="Use a plain video player instead">▶ Simple player</button>' + (resumeAt(id) ? '<button class="btn pri" id="th-rs">▶ Resume ' + esc(clockT(resumeAt(id).t)) + '</button>' : '') + '<button class="btn" id="th-dl" title="Save the movie file">⬇ Download</button><button class="btn" id="th-l">' + (watchlist().indexOf(id) >= 0 ? "✓ On my list" : "+ My list") + "</button></div>" });
    try { $("iframe", m.body).src = "https://archive.org/embed/" + encodeURIComponent(id); } catch (e) { I.toast("This device blocked the movie from loading: " + (e && e.message || e), true); }
    $("#th-t", m.body).textContent = title + (year ? " (" + year + ")" : "");
    nlLink(m, "https://archive.org/details/" + encodeURIComponent(id));
    $("#th-dl", m.body).onclick = function () { movieDownload(id, title); };
    $("#th-wp", m.body).onclick = function () { m.close(); watchParty({ id: id, title: title, year: year }); };
    if ($("#th-rs", m.body)) $("#th-rs", m.body).onclick = function (e) { e.target.remove(); $("#th-sp", m.body).click(); };
    $("#th-sp", m.body).onclick = function (e) {
      var btn = e.target; btn.disabled = true; btn.textContent = "Loading…";
      movieFile(id).then(function (f) {
        var v = document.createElement("video"); v.controls = true; v.autoplay = true; v.setAttribute("playsinline", ""); v.src = f.url;
        trackResume(v, id, title, year, true);
        var box = $(".vplayer", m.body); box.innerHTML = ""; box.appendChild(v);
        btn.textContent = "Simple player on";
      }).catch(function (er) { btn.disabled = false; btn.textContent = "▶ Simple player"; I.toast(er.message, true); });
    };
    $("#th-l", m.body).onclick = function (e) {
      var w = watchlist(), i = w.indexOf(id);
      if (i >= 0) w.splice(i, 1); else w.unshift(id);
      I.ls("i3movies", JSON.stringify(w.slice(0, 100)));
      e.target.textContent = i >= 0 ? "+ My list" : "✓ On my list";
      if (genre === "My list") renderMovies();
    };
    var seen = I.lsj("i3moviehist", []).filter(function (x) { return x !== id; }); seen.unshift(id); I.ls("i3moviehist", JSON.stringify(seen.slice(0, 30)));
  }
  function watchlist() { return I.lsj("i3movies", []); }
  // The smallest MP4 the Internet Archive has for a film, for the plain player and watch parties.
  var fileCache = {};
  function movieFile(id) {
    if (fileCache[id]) return Promise.resolve(fileCache[id]);
    return fetch("https://archive.org/metadata/" + encodeURIComponent(id) + "/files").then(function (r) { return r.json(); }).then(function (j) {
      var mp4 = (j.result || []).filter(function (f) { return /\.mp4$/i.test(f.name || "") && (+f.size || 0) > 5e6; });
      mp4.sort(function (a, b) { return (+a.size || 0) - (+b.size || 0); });
      if (!mp4.length) throw new Error("This film has no plain video file. The normal player still works.");
      var f = mp4[0];
      return (fileCache[id] = { url: "https://archive.org/download/" + encodeURIComponent(id) + "/" + f.name.split("/").map(encodeURIComponent).join("/"), size: +f.size || 0 });
    }, function () { throw new Error("Couldn't reach the Internet Archive from here."); });
  }

  // ---------- Watch party: everyone in the room watches the same movie at the same moment ----------
  // Uses the site's game rooms (private, so they don't show in the open rooms list). Anyone in the party can pause, play or skip.
  var mpP = null;
  function loadMp() {
    if (window.I3MP) return Promise.resolve(window.I3MP);
    if (mpP) return mpP;
    mpP = new Promise(function (res, rej) {
      if (!window.I3MP_API && I.API) window.I3MP_API = I.API;
      var sc = document.createElement("script"); sc.src = (I.BASE || "") + "i3mp.js?v=" + (window.I3_V || "");
      sc.onload = function () { window.I3MP ? res(window.I3MP) : rej(new Error("The party helper didn't load.")); };
      sc.onerror = function () { mpP = null; rej(new Error("The party helper didn't load. Your network may block it.")); };
      document.head.appendChild(sc);
    });
    return mpP;
  }
  function partyCode() { var c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", s = ""; for (var i = 0; i < 5; i++) s += c[Math.floor(Math.random() * c.length)]; return s; }
  function watchParty(o) {
    var host = !!o.id, room = null, v = null, quiet = 0, syncT = 0, closed = false;
    var me = I.me && I.me();
    var name = (me && me.name) || I.ls("i3name") || ("Viewer" + Math.floor(100 + Math.random() * 900));
    var m = I.modal({ title: "", cls: "xwide", onClose: function () { closed = true; clearInterval(syncT); if (v) try { v.pause(); } catch (e) {} if (room) room.leave(); },
      body: '<div class="wp"><div class="wp-main"><div class="vplayer wp-v"><div class="wp-wait muted">Connecting to the party…</div></div>' +
        '<div style="font-size:20px;font-weight:700;margin-top:10px" id="wp-t">Watch party</div><div class="muted small" id="wp-s"></div></div>' +
        '<div class="wp-side"><div class="wp-code"><div class="muted small">Party code</div><b id="wp-c">…</b><div class="row" style="gap:6px;margin-top:6px"><button class="btn" id="wp-cp">Copy invite</button><button class="btn" id="wp-sy" title="Jump to where everyone else is">Sync me</button></div></div>' +
        '<div class="muted small" style="margin-top:10px">Watching</div><div id="wp-ppl" class="wp-ppl"></div>' +
        '<div class="wp-log" id="wp-log"></div><div class="row" style="gap:6px"><input class="field" id="wp-in" maxlength="200" placeholder="Say something"><button class="btn pri" id="wp-go">Send</button></div></div></div>' });
    var log = $("#wp-log", m.body);
    function line(who, text, color) {
      var d = document.createElement("div"); d.className = "wp-line";
      var b = document.createElement("b"); b.textContent = who ? who + ": " : ""; if (color) b.style.color = color;
      var t = document.createElement("span"); t.textContent = text; if (!who) t.className = "muted";
      d.append(b, t); log.appendChild(d); log.scrollTop = log.scrollHeight;
      while (log.children.length > 120) log.removeChild(log.firstChild);
    }
    function status(t) { $("#wp-s", m.body).textContent = t; }
    function ppl() {
      var box = $("#wp-ppl", m.body); box.innerHTML = "";
      (room ? room.players : []).forEach(function (p) {
        var s = document.createElement("span"); s.className = "wp-p"; s.textContent = (p.id === room.hostId ? "★ " : "") + p.name + (room.me && p.id === room.me.id ? " (you)" : "");
        if (p.color) s.style.borderColor = p.color; box.appendChild(s);
      });
    }
    function state() { return { k: "sync", t: v ? v.currentTime : 0, p: v ? !v.paused : false, at: Date.now() }; }
    function send(why) { if (room && v && Date.now() > quiet) room.sendAll(Object.assign(state(), { why: why || "" })); }
    function apply(d, from) {
      if (!v || !d) return;
      var target = d.t + (d.p ? Math.max(0, Math.min(5, (Date.now() - d.at) / 1000)) : 0);
      quiet = Date.now() + 700;
      if (Math.abs(v.currentTime - target) > 1.5) { try { v.currentTime = target; } catch (e) {} }
      if (d.p && v.paused) v.play().catch(function () { status("Tap play to catch up with the party."); });
      else if (!d.p && !v.paused) v.pause();
      if (d.why && from && room.player(from)) line("", room.player(from).name + (d.why === "pause" ? " paused" : d.why === "play" ? " pressed play" : " skipped to " + clock(d.t)));
    }
    function clock(t) { t = Math.floor(t || 0); var h = Math.floor(t / 3600), mn = Math.floor(t / 60) % 60, sc = t % 60; return (h ? h + ":" + (mn < 10 ? "0" : "") : "") + mn + ":" + (sc < 10 ? "0" : "") + sc; }
    function setMovie(mv) {
      if (!mv || v) return;
      $("#wp-t", m.body).textContent = mv.title + (mv.year ? " (" + mv.year + ")" : "");
      v = document.createElement("video"); v.controls = true; v.preload = "auto"; v.setAttribute("playsinline", ""); v.src = mv.url;
      trackResume(v, mv.id, mv.title, mv.year, false);
      var box = $(".wp-v", m.body); box.innerHTML = ""; box.appendChild(v);
      v.addEventListener("play", function () { send("play"); });
      v.addEventListener("pause", function () { if (!v.ended) send("pause"); });
      v.addEventListener("seeked", function () { send("seek"); });
      v.addEventListener("error", function () { status("The movie file didn't load. Try another movie, or the normal player."); });
      status(host ? "You started this party. Press play when everyone is here." : "You're in. The movie follows the party.");
      if (!host) room.toHost({ k: "hello" });
    }
    var sc = o.code ? String(o.code).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) : partyCode();
    Promise.all([loadMp(), host ? movieFile(o.id) : Promise.resolve(null)]).then(function (res) {
      if (closed) return;
      return res[0].join("WatchParty", sc, { private: true, name: name, title: "Watch party" }).then(function (r) {
        room = r; if (closed) { r.leave(); return; }
        if (I.badge) I.badge("party");
        $("#wp-c", m.body).textContent = sc;
        if (host) {
          var mv = { id: o.id, title: o.title, year: o.year || "", url: res[1].url };
          if (!room.state.movie) room.setState("movie", mv);
          room.setMeta({ max: 16, title: "Watch party" });
          setMovie(room.state.movie || mv);
          line("", "Party started. Send your friends the code " + sc + ".");
        } else if (room.state.movie) setMovie(room.state.movie);
        else line("", "Waiting for the host to pick a movie…");
        ppl();
        room.on("players", ppl); room.on("host", ppl);
        room.on("join", function (p) { line("", p.name + " joined"); if (room.isHost && v) room.to(p.id, state()); });
        room.on("leave", function () { ppl(); });
        room.on("state", function (k, val) { if (k === "movie") setMovie(val); });
        room.on("b", function (d, f) { if (d && d.k === "sync" && f !== room.me.id) apply(d, f); });
        room.on("to", function (d) { if (d && d.k === "sync") apply(d); });
        room.on("h", function (d, f) { if (d && d.k === "hello" && v) room.to(f, state()); });
        room.on("chat", function (c) { line(c.name, c.text, c.color); });
        room.on("close", function () { if (!closed) status("Lost the connection to the party. Close this and join again with the code."); });
        room.on("error", function (e) { status(e); });
        syncT = setInterval(function () { if (room && room.isHost && v && !v.paused) room.sendAll(state()); }, 5000);
      });
    }).catch(function (e) { if (!closed) { $(".wp-v", m.body).innerHTML = ""; var d = document.createElement("div"); d.className = "wp-wait"; d.textContent = e.message || String(e); $(".wp-v", m.body).appendChild(d); } });
    function sendChat() { var i = $("#wp-in", m.body), t = i.value.trim(); if (!t || !room) return; room.chat(t); i.value = ""; }
    $("#wp-go", m.body).onclick = sendChat;
    $("#wp-in", m.body).onkeydown = function (e) { if (e.key === "Enter") sendChat(); };
    $("#wp-cp", m.body).onclick = function () { I.copyText("Join my watch party on i372847! Open the Movies tab, press Join a party and type the code " + sc + ".", "Invite"); };
    $("#wp-sy", m.body).onclick = function () { if (room && !room.isHost) room.toHost({ k: "hello" }); else I.toast("You're the host, so everyone follows you."); };
  }
  I.watchParty = watchParty;
  I.movies = function () { return MOVIES.slice(); };
  I.theater = function (id, title, year) { theater(id, title, year); };
  // Public domain films can be saved: list the Internet Archive's video files for this film.
  function fmtSize(b) { b = +b || 0; return b > 1e9 ? (b / 1e9).toFixed(1) + " GB" : b > 1e6 ? Math.round(b / 1e6) + " MB" : b ? Math.round(b / 1e3) + " KB" : ""; }
  function movieDownload(id, title) {
    var m = I.modal({ title: "Download " + title, body: '<p class="muted">This film is in the public domain, so it\'s free to save and keep.</p><div id="md-list" class="muted">Finding the movie files…</div>' +
      '<p class="muted small">Big files can take a while. If a file opens in a player instead of saving, use the player\'s ⋮ menu and pick Download.</p><p class="small"><a target="_blank" rel="noopener" id="md-all">All download options on the Internet Archive</a></p>' });
    $("#md-all", m.body).href = "https://archive.org/details/" + encodeURIComponent(id) + "#download";
    var box = $("#md-list", m.body);
    fetch("https://archive.org/metadata/" + encodeURIComponent(id) + "/files").then(function (r) { return r.json(); }).then(function (j) {
      var files = (j.result || []).filter(function (f) { return /\.(mp4|m4v|ogv|webm|mkv|avi|mpe?g)$/i.test(f.name || "") && f.source !== "metadata"; });
      files.sort(function (a, b) { var pa = /\.mp4$/i.test(a.name) ? 0 : 1, pb = /\.mp4$/i.test(b.name) ? 0 : 1; return pa - pb || (+a.size || 0) - (+b.size || 0); });
      files = files.slice(0, 6);
      if (!files.length) { box.textContent = "No separate video file is listed for this one. Try the Internet Archive link below."; return; }
      box.className = ""; box.innerHTML = "";
      files.forEach(function (f) {
        var r = el('<div class="row" style="justify-content:space-between;gap:8px;margin:6px 0"><span class="grow small"></span><a class="btn" target="_blank" rel="noopener">⬇ Save</a></div>');
        $("span", r).textContent = f.name.replace(/^.*\//, "") + (f.size ? " · " + fmtSize(f.size) : "") + (f.format ? " · " + f.format : "");
        var a = $("a", r); a.href = "https://archive.org/download/" + encodeURIComponent(id) + "/" + f.name.split("/").map(encodeURIComponent).join("/"); a.setAttribute("download", "");
        box.appendChild(r);
      });
    }).catch(function () { box.textContent = "Couldn't reach the Internet Archive from here. The link below has every download option."; });
  }
  function buildMovies() {
    if (mBuilt) return; mBuilt = true;
    $("#page-movies").innerHTML = '<div class="pg"><h2>Movies</h2><p class="sub">' + MOVIES.length + ' free classic movies that are in the public domain, streamed from the Internet Archive. Every one can be downloaded too.</p>' +
      '<div class="row"><input class="field" id="m-q" placeholder="Search more public domain films" style="max-width:420px"><button class="btn" id="m-go">Search</button><button class="btn" id="m-rand" title="Play a random movie">🎲 Random movie</button></div>' +
      '<div class="row wp-join"><span class="muted small">👥 Watch with friends: open any movie and press Watch together, or join a party</span><input class="field" id="m-pc" maxlength="8" placeholder="Party code" style="max-width:140px;text-transform:uppercase"><button class="btn" id="m-pj">Join a party</button></div>' +
      '<div class="chipbar" id="m-g"></div><div class="vgrid" id="m-grid"></div></div>';
    GENRES.concat(["My list", "Recently watched"]).forEach(function (gn) {
      var b = el('<button class="chip"></button>'); b.textContent = gn; b.dataset.g = gn; if (gn === genre) b.classList.add("on");
      $("#m-g").appendChild(b);
    });
    $("#m-g").onclick = function (e) { var b = e.target.closest("[data-g]"); if (!b) return; genre = b.dataset.g; $("#m-g").querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("on", x === b); }); renderMovies(); };
    $("#m-go").onclick = search;
    $("#m-rand").onclick = function () { var pool = genre !== "All" && genre !== "My list" ? MOVIES.filter(function (m) { return m[3] === genre; }) : MOVIES; var m = pool[Math.floor(Math.random() * pool.length)]; theater(m[0], m[1], m[2]); };
    $("#m-q").onkeydown = function (e) { if (e.key === "Enter") search(); };
    $("#m-pj").onclick = function () { var c = $("#m-pc").value.trim(); if (c.length < 4) return I.toast("Type the party code first.", true); watchParty({ code: c }); };
    $("#m-pc").onkeydown = function (e) { if (e.key === "Enter") $("#m-pj").click(); };
    renderMovies();
  }
  function renderMovies() {
    var g = $("#m-grid"); g.innerHTML = "";
    var list = MOVIES;
    if (genre === "My list") {
      var w = watchlist(), map = {};
      MOVIES.forEach(function (m) { map[m[0]] = m; });
      list = w.map(function (id) { return map[id] || [id, id.replace(/[_-]+/g, " "), 0]; });
      if (!list.length) { g.innerHTML = '<div class="muted">Add movies to your list with the + My list button.</div>'; return; }
    } else if (genre === "Recently watched") {
      var mapR = {}; MOVIES.forEach(function (m) { mapR[m[0]] = m; });
      list = I.lsj("i3moviehist", []).map(function (id) { return mapR[id] || [id, (resumes()[id] || {}).n || id.replace(/[_-]+/g, " "), (resumes()[id] || {}).y || 0]; });
      if (!list.length) { g.innerHTML = '<div class="muted">Movies you open show up here.</div>'; return; }
    } else if (genre !== "All") list = MOVIES.filter(function (m) { return m[3] === genre; });
    if (genre === "All") {
      var all = resumes(), cont = Object.keys(all).filter(function (k) { return resumeAt(k); }).sort(function (a, b) { return all[b].at - all[a].at; }).slice(0, 10);
      if (cont.length) {
        var wrap = el('<div style="grid-column:1/-1"><div class="mrow-t">▶ Continue watching</div><div class="mrow"></div></div>');
        cont.forEach(function (k) { $(".mrow", wrap).appendChild(movieCard(k, all[k].n || k, all[k].y)); });
        g.appendChild(wrap);
      }
    }
    list.forEach(function (m) { g.appendChild(movieCard(m[0], m[1], m[2])); });
  }
  function search() {
    var q = $("#m-q").value.trim().replace(/[^\w\s'.-]/g, " ").trim();
    if (!q) { renderMovies(); return; }
    var g = $("#m-grid"); g.innerHTML = '<div class="muted">Searching…</div>';
    $("#m-g").querySelectorAll(".chip").forEach(function (x) { x.classList.remove("on"); });
    var query = "collection:feature_films AND mediatype:movies AND licenseurl:*publicdomain* AND title:(" + q + ")";
    var url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent(query) + "&fl[]=identifier&fl[]=title&fl[]=year&fl[]=subject&sort[]=downloads+desc&rows=48&output=json";
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      var docs = ((j.response || {}).docs || []).filter(function (d) { return !BLOCK.test(String(d.title) + " " + [].concat(d.subject || []).join(" ")); });
      g.innerHTML = "";
      if (!docs.length) { g.innerHTML = '<div class="muted">No public domain films found for that.</div>'; return; }
      docs.forEach(function (d) { g.appendChild(movieCard(d.identifier, [].concat(d.title)[0], d.year)); });
    }).catch(function () { g.innerHTML = '<div class="muted">Search could not reach the Internet Archive. The picks above still work.</div>'; });
  }
  I.onPage("movies", buildMovies);
})();

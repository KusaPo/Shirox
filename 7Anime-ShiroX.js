const base = "https://7anime.co";
function absolute(path, origin) {
    if (!path) return "";
    path = path.replace(/&amp;/g, "&");
    if (/^https?:\/\//i.test(path)) return path;
    if (path.startsWith("//")) return "https:" + path;
    if (path.startsWith("/")) return origin.match(/^https?:\/\/[^/]+/)[0] + path;
    return origin.slice(0, origin.lastIndexOf("/") + 1) + path;
}
function attr(tag, key) {
    const match = tag.match(new RegExp("\\s" + key + "\\s*=\\s*([\"'])(.*?)\\1", "i"));
    return match ? match[2] : "";
}
async function page(url) {
    const response = await fetchv2(url, {Referer: base + "/"}, "GET", null);
    if (!response || response.status >= 400) throw Error("7Anime page unavailable");
    return await response.text();
}
async function searchResults(keyword) {
    const url = base + "/search.html?keyword=" + encodeURIComponent(keyword).replace(/%20/g, "+");
    const html = await page(url);
    const results = [];
    for (const card of html.match(/<article\b[^>]*>[\s\S]*?<\/article>/gi) || []) {
        const anchor = (card.match(/<a\b[^>]*>/gi) || []).find(a => attr(a,"class").split(/\s+/).includes("cona"));
        const heading = card.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
        if (!anchor || !heading || !attr(anchor,"href")) continue;
        const img = (card.match(/<img\b[^>]*>/i) || [""])[0];
        results.push({title:heading[1].replace(/<[^>]+>/g,"").replace(/&amp;/g,"&").trim(),
            href:absolute(attr(anchor,"href"),url), image:absolute(attr(img,"data-src") || attr(img,"src"),url)});
    }
    return JSON.stringify(results);
}
async function extractDetails(url) {
    const meta = ((await page(url)).match(/<meta\b[^>]*>/gi) || []).find(m => attr(m,"name")==="description");
    return JSON.stringify([{description:meta ? attr(meta,"content") : "",aliases:"",airdate:""}]);
}
async function extractEpisodes(url) {
    const prefix = url.replace(base + "/anime/",base + "/watch/").replace(/\/$/,"") + "-episode-";
    const episodes = new Map();
    for (const a of (await page(url)).match(/<a\b[^>]*>/gi) || []) {
        const href = absolute(attr(a,"href"),url);
        if (!href.startsWith(prefix)) continue;
        const n = href.slice(prefix.length).match(/^(\d+(?:\.\d+)?)(?:[/?#]|$)/);
        if (n) episodes.set(+n[1],{number:+n[1],href});
    }
    if (!episodes.size) throw Error("No episode links found on the 7Anime title page");
    return JSON.stringify(Array.from(episodes.values()).sort((a,b)=>a.number-b.number));
}
async function extractStreamUrl(url) {
    const frame = ((await page(url)).match(/<iframe\b[^>]*>/gi) || []).find(f=>attr(f,"id")==="iframe-to-load");
    const player = absolute(frame && attr(frame,"src"),url);
    if (!player) throw Error("7Anime episode has no player");
    const media = /^https?:\/\/.+\.(?:m3u8|mp4)(?:[?#]|$)/i;
    let links = [player];
    if (!media.test(player)) {
        const capture = await networkFetch(player,{headers:{Referer:url},timeoutSeconds:15,waitForSelectors:["video"],returnHTML:false});
        links = (capture && capture.requests || []).map(r=>typeof r==="string"?r:r.url);
    }
    const streams = Array.from(new Set(links.filter(link=>media.test(link)))).map(link=>({
        title:"7Anime",streamUrl:link,headers:{Referer:media.test(player)?url:player}
    }));
    if (!streams.length) throw Error("7Anime player returned no HLS or MP4 stream");
    return JSON.stringify({streams,subtitle:"",subtitleHeaders:{},allSubtitles:[]});
}

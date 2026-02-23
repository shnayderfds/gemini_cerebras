$path = "popup.js"
$content = Get-Content -Raw $path
$old = '- CRITICAL: If the user says "search for X" or "find X" and they are NOT already on a search engine (Google, YouTube, Amazon), you MUST navigate to one (set intent="navigate_site", destination="google" or "youtube").'
$new = '- If the user says "search for X" or "find X" without naming a site, ask a clarification question unless the current page is already a search engine (Google, YouTube, Amazon) and clearly matches the intent.' + "`n" + '- If the request is a general information query ("how does X work", "what is X"), ask whether to search the web (Google), videos (YouTube), or a specific site when the destination is ambiguous.'
if ($content -notmatch [regex]::Escape($old)) { Write-Error "Target string not found"; exit 1 }
$content = $content.Replace($old, $new)
Set-Content $path $content

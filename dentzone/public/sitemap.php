<?php
/**
 * DentZone Dynamic Auto-Updating Sitemap
 * Automatically fetches all active categories and products from the API,
 * keeps a rolling 12-hour server cache for fast delivery,
 * and ensures Google always has an up-to-the-minute list of all products
 * without any manual intervention.
 */

// Disable error reporting output to avoid invalid XML syntax
error_reporting(0);
ini_set('display_errors', '0');

$SITE_URL = 'https://dentzone.shop';
$API_BASE = 'https://dentzoneapi.runasp.net';
$SECRET_KEY = 'DentZone$Secure#Route@Key!2026';
$PREFIX = 'dze_';

$CACHE_FILE = __DIR__ . '/sitemap_cache.xml';
$STATIC_FALLBACK = __DIR__ . '/sitemap.xml';
$CACHE_TTL = 43200; // 12 hours

// If fresh cache exists, serve immediately
if (file_exists($CACHE_FILE) && (time() - filemtime($CACHE_FILE) < $CACHE_TTL)) {
    header('Content-Type: application/xml; charset=utf-8');
    readfile($CACHE_FILE);
    exit;
}

function stableSalt($value) {
    global $SECRET_KEY;
    $input = $SECRET_KEY . ':' . $value;
    $hash = 0x811c9dc5;
    $len = strlen($input);
    for ($i = 0; $i < $len; $i++) {
        $hash ^= ord($input[$i]);
        // 32-bit unsigned multiplication
        $hash = ($hash * 0x01000193) & 0xFFFFFFFF;
    }
    return $hash & 0xFF;
}

function computeChecksum($bytes) {
    $sum = 0xaa;
    $count = count($bytes);
    for ($i = 0; $i < $count; $i++) {
        $sum = ($sum ^ $bytes[$i]) & 0xFF;
    }
    return $sum;
}

function generateKeystream($key, $salt, $length) {
    $stream = [];
    $keyLen = strlen($key);
    $state = ($salt ^ 0x5a) & 0xFFFFFFFF;
    for ($i = 0; $i < $length; $i++) {
        $keyChar = ord($key[$i % $keyLen]);
        $state = (($state * 1664525 + 1013904223 + $keyChar + $i) & 0xFFFFFFFF);
        $stream[$i] = (($state >> 16) & 0xFF);
    }
    return $stream;
}

function encryptId($id) {
    global $SECRET_KEY, $PREFIX;
    if ($id === null || $id === '') return '';
    $strId = trim((string)$id);
    if ($strId === '' || $strId === 'default') return $strId;
    if (strpos($strId, $PREFIX) === 0) return $strId;

    $rawBytes = array_values(unpack('C*', $strId));
    $salt = stableSalt($strId);
    $checksum = computeChecksum($rawBytes);
    $keystream = generateKeystream($SECRET_KEY, $salt, count($rawBytes));

    $cipherBytes = [];
    $count = count($rawBytes);
    for ($i = 0; $i < $count; $i++) {
        $cipherBytes[$i] = ($rawBytes[$i] ^ $keystream[$i]) & 0xFF;
    }

    $packed = array_merge([$salt, $checksum], $cipherBytes);
    $packedStr = pack('C*', ...$packed);
    $b64 = base64_encode($packedStr);
    $b64Url = rtrim(strtr($b64, '+/', '-_'), '=');

    return $PREFIX . $b64Url;
}

function fetchJson($url) {
    $ctx = stream_context_create([
        'http' => [
            'timeout' => 15,
            'header'  => "User-Agent: DentZoneSitemapBot/1.0\r\n"
        ]
    ]);
    $res = @file_get_contents($url, false, $ctx);
    if ($res === false) return null;
    return json_decode($res, true);
}

// Fetch categories and products
$today = date('Y-m-d');
$urls = [];

// Static Pages
$urls[] = ['loc' => "$SITE_URL/", 'lastmod' => $today, 'freq' => 'daily', 'priority' => '1.0'];
$urls[] = ['loc' => "$SITE_URL/products", 'lastmod' => $today, 'freq' => 'daily', 'priority' => '0.9'];
$urls[] = ['loc' => "$SITE_URL/categories", 'lastmod' => $today, 'freq' => 'weekly', 'priority' => '0.9'];
$urls[] = ['loc' => "$SITE_URL/offers", 'lastmod' => $today, 'freq' => 'daily', 'priority' => '0.8'];
$urls[] = ['loc' => "$SITE_URL/vendors", 'lastmod' => $today, 'freq' => 'weekly', 'priority' => '0.7'];
$urls[] = ['loc' => "$SITE_URL/articles", 'lastmod' => $today, 'freq' => 'daily', 'priority' => '0.9'];
$urls[] = ['loc' => "$SITE_URL/privacy-policy", 'lastmod' => $today, 'freq' => 'monthly', 'priority' => '0.3'];
$urls[] = ['loc' => "$SITE_URL/terms-and-conditions", 'lastmod' => $today, 'freq' => 'monthly', 'priority' => '0.3'];
$urls[] = ['loc' => "$SITE_URL/refund-policy", 'lastmod' => $today, 'freq' => 'monthly', 'priority' => '0.3'];

// Fetch Categories
$categories = fetchJson("$API_BASE/api/Categories?lang=1");
if (is_array($categories)) {
    foreach ($categories as $cat) {
        $catId = $cat['id'] ?? $cat['categoryId'] ?? null;
        if ($catId) {
            $encCatId = encryptId($catId);
            $urls[] = [
                'loc' => "$SITE_URL/categories/$encCatId",
                'lastmod' => $today,
                'freq' => 'weekly',
                'priority' => '0.8'
            ];
        }
    }
}

// Fetch Products (page by page)
$page = 1;
$pageSize = 100;
$seenIds = [];
$hasFetchedProducts = false;

while ($page <= 35) { // Cap at 3,500 products for performance
    $items = fetchJson("$API_BASE/api/Products/search-product?page=$page&pageSize=$pageSize");
    if (!is_array($items) || empty($items)) {
        break;
    }
    $hasFetchedProducts = true;
    foreach ($items as $item) {
        $id = $item['productId'] ?? $item['id'] ?? null;
        if ($id && !isset($seenIds[$id])) {
            $seenIds[$id] = true;
            $invId = $item['inventoryId'] ?? $item['inventoryUserId'] ?? null;
            $encInvId = $invId ? encryptId($invId) : 'default';
            $encProdId = encryptId($id);

            $urls[] = [
                'loc' => "$SITE_URL/categories/inventory/$encInvId/product/$encProdId",
                'lastmod' => $today,
                'freq' => 'weekly',
                'priority' => '0.8'
            ];
        }
    }
    if (count($items) < $pageSize) {
        break;
    }
    $page++;
}

// Fetch Articles
$articlesData = fetchJson("$API_BASE/api/Articles?PageSize=100");
$articleItems = [];
if (is_array($articlesData)) {
    $articleItems = isset($articlesData['items']) && is_array($articlesData['items']) ? $articlesData['items'] : $articlesData;
}
foreach ($articleItems as $article) {
    $artId = $article['id'] ?? null;
    if ($artId) {
        $lastmod = !empty($article['publishedAt']) ? substr((string)$article['publishedAt'], 0, 10) : $today;
        $urls[] = [
            'loc' => "$SITE_URL/articles/$artId",
            'lastmod' => $lastmod,
            'freq' => 'weekly',
            'priority' => '0.8'
        ];
    }
}

// Fetch Article Tags
$articleTags = fetchJson("$API_BASE/api/Articles/tags");
if (is_array($articleTags)) {
    foreach ($articleTags as $tag) {
        $slug = $tag['slug'] ?? null;
        if ($slug) {
            $encodedSlug = rawurlencode((string)$slug);
            $urls[] = [
                'loc' => "$SITE_URL/articles?tag=$encodedSlug",
                'lastmod' => $today,
                'freq' => 'weekly',
                'priority' => '0.7'
            ];
        }
    }
}

// Fallback safety: If API was temporarily unreachable, serve existing static or cached sitemap
if (!$hasFetchedProducts && file_exists($STATIC_FALLBACK)) {
    header('Content-Type: application/xml; charset=utf-8');
    readfile($STATIC_FALLBACK);
    exit;
}

// Build XML
$xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
$xml .= "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n";
foreach ($urls as $u) {
    $loc = htmlspecialchars($u['loc'], ENT_XML1, 'UTF-8');
    $xml .= "  <url>\n";
    $xml .= "    <loc>{$loc}</loc>\n";
    $xml .= "    <lastmod>{$u['lastmod']}</lastmod>\n";
    $xml .= "    <changefreq>{$u['freq']}</changefreq>\n";
    $xml .= "    <priority>{$u['priority']}</priority>\n";
    $xml .= "  </url>\n";
}
$xml .= "</urlset>\n";

// Save to cache
@file_put_contents($CACHE_FILE, $xml);

// Output to client
header('Content-Type: application/xml; charset=utf-8');
echo $xml;

<?php
declare(strict_types=1);

// Public, stateless MCP Streamable HTTP endpoint (legacy protocol revisions).
// Only the reviewed build-time public snapshot can be read; no filesystem paths,
// external services, credentials, user storage, or mutations are exposed.
ini_set('display_errors', '0');
const MCP_VERSIONS = ['2025-11-25', '2025-06-18'];
const MAX_BODY_BYTES = 32768;
const MAX_DATA_BYTES = 524288;
const MAX_HEADER_BYTES = 4096;
const MAX_JSON_DEPTH = 16;
const TOOL_DATA = [
    'get_profile' => 'profile',
    'list_projects' => 'projects',
    'list_skills' => 'skills',
    'get_cv_links' => 'cv',
    'get_contact_links' => 'contact',
];

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');

function respond(int $status, ?array $payload = null): never
{
    http_response_code($status);
    if ($payload !== null) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }
    exit;
}

function rpc_error(int $status, mixed $id, int $code, string $message, ?array $data = null): never
{
    $error = ['code' => $code, 'message' => $message];
    if ($data !== null) {
        $error['data'] = $data;
    }
    respond($status, ['jsonrpc' => '2.0', 'id' => $id, 'error' => $error]);
}

function rpc_result(mixed $id, array|object $result): never
{
    respond(200, ['jsonrpc' => '2.0', 'id' => $id, 'result' => $result]);
}

function only_keys(object $value, array $allowed): bool
{
    return array_diff(array_keys(get_object_vars($value)), $allowed) === [];
}

function safe_string(mixed $value, int $max): bool
{
    return is_string($value) && strlen($value) >= 1 && strlen($value) <= $max;
}

function valid_id(mixed $value): bool
{
    return is_int($value) || safe_string($value, 128);
}

function validate_origin_and_host(): void
{
    // Do not trust proxies' forwarded headers. The production domains are exact.
    $host = strtolower($_SERVER['HTTP_HOST'] ?? '');
    $hosts = [
        'maurotrejoportafolio.com', 'maurotrejoportafolio.com:443',
        'www.maurotrejoportafolio.com', 'www.maurotrejoportafolio.com:443',
    ];
    $origins = ['https://www.maurotrejoportafolio.com', 'https://maurotrejoportafolio.com'];
    if (PHP_SAPI === 'cli-server' && preg_match('/^(?:localhost|127\.0\.0\.1):[0-9]{1,5}$/D', $host) === 1) {
        $hosts[] = $host;
        $origins[] = 'http://' . $host;
    }
    if (!in_array($host, $hosts, true)) {
        rpc_error(403, null, -32600, 'Forbidden host');
    }
    if (isset($_SERVER['HTTP_ORIGIN'])) {
        $origin = $_SERVER['HTTP_ORIGIN'];
        if (!in_array($origin, $origins, true)) {
            rpc_error(403, null, -32600, 'Forbidden origin');
        }
        // Same-origin browsers only: no wildcard, no arbitrary reflection.
        // Clients outside a browser need no CORS header and use no Origin.
        header('Vary: Origin', false);
    }
}

function acceptable(string $value): bool
{
    if ($value === '' || strlen($value) > MAX_HEADER_BYTES) {
        return false;
    }
    $media = [];
    foreach (explode(',', strtolower($value)) as $part) {
        $segments = explode(';', $part);
        $type = trim(array_shift($segments));
        $enabled = true;
        foreach ($segments as $parameter) {
            $parameter = trim($parameter);
            if (preg_match('/^q\s*=/D', $parameter) === 1 &&
                (preg_match('/^q\s*=\s*(0(?:\.[0-9]{0,3})?|1(?:\.0{0,3})?)$/D', $parameter, $quality) !== 1 ||
                 (float) $quality[1] <= 0.0)) {
                $enabled = false;
            }
        }
        if ($enabled) {
            $media[$type] = true;
        }
    }
    return isset($media['application/json'], $media['text/event-stream']);
}

function load_snapshot(): object
{
    $path = __DIR__ . '/data/mcp-public.json';
    $raw = @file_get_contents($path, false, null, 0, MAX_DATA_BYTES + 1);
    if (!is_string($raw) || strlen($raw) > MAX_DATA_BYTES) {
        throw new RuntimeException('Snapshot unavailable');
    }
    $snapshot = json_decode($raw, false, MAX_JSON_DEPTH, JSON_THROW_ON_ERROR);
    if (!is_object($snapshot) || !is_object($snapshot->serverInfo ?? null) ||
        !is_array($snapshot->tools ?? null) || !is_object($snapshot->data ?? null)) {
        throw new RuntimeException('Invalid snapshot');
    }
    foreach (['name', 'title', 'version', 'websiteUrl'] as $field) {
        if (!safe_string($snapshot->serverInfo->{$field} ?? null, 512)) {
            throw new RuntimeException('Invalid server identity');
        }
    }
    $toolNames = [];
    foreach ($snapshot->tools as $tool) {
        if (!is_object($tool) || !is_string($tool->name ?? null) ||
            !isset(TOOL_DATA[$tool->name]) || !is_object($tool->inputSchema ?? null)) {
            throw new RuntimeException('Invalid tools');
        }
        $toolNames[] = $tool->name;
    }
    if (count($toolNames) !== count(TOOL_DATA) ||
        count(array_unique($toolNames)) !== count(TOOL_DATA)) {
        throw new RuntimeException('Unexpected tools');
    }
    foreach (TOOL_DATA as $key) {
        $localized = $snapshot->data->{$key} ?? null;
        if (!is_object($localized) ||
            !property_exists($localized, 'es') || !property_exists($localized, 'en')) {
            throw new RuntimeException('Missing public data');
        }
    }
    return $snapshot;
}

validate_origin_and_host();

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    // This server does not offer an SSE listening stream or session termination.
    respond(405);
}

$contentType = $_SERVER['CONTENT_TYPE'] ?? '';
if (strlen($contentType) > MAX_HEADER_BYTES ||
    strtolower(trim(explode(';', $contentType, 2)[0])) !== 'application/json') {
    rpc_error(415, null, -32600, 'Content-Type must be application/json');
}
if (!acceptable($_SERVER['HTTP_ACCEPT'] ?? '')) {
    rpc_error(406, null, -32600, 'Accept must include application/json and text/event-stream');
}
if (isset($_SERVER['CONTENT_LENGTH']) &&
    (preg_match('/^[0-9]+$/D', $_SERVER['CONTENT_LENGTH']) !== 1 ||
     (int) $_SERVER['CONTENT_LENGTH'] > MAX_BODY_BYTES)) {
    rpc_error(413, null, -32600, 'Request too large');
}
$input = fopen('php://input', 'rb');
if ($input === false) {
    rpc_error(400, null, -32700, 'Parse error');
}
$body = stream_get_contents($input, MAX_BODY_BYTES + 1);
fclose($input);
if (!is_string($body) || strlen($body) > MAX_BODY_BYTES) {
    rpc_error(413, null, -32600, 'Request too large');
}
try {
    $request = json_decode($body, false, MAX_JSON_DEPTH, JSON_THROW_ON_ERROR);
} catch (JsonException) {
    rpc_error(400, null, -32700, 'Parse error');
}
// A Streamable HTTP POST contains one JSON-RPC message, not a batch.
if (!is_object($request) || ($request->jsonrpc ?? null) !== '2.0' ||
    !safe_string($request->method ?? null, 128) ||
    !only_keys($request, ['jsonrpc', 'id', 'method', 'params'])) {
    rpc_error(400, null, -32600, 'Invalid request');
}
$hasId = property_exists($request, 'id');
if ($hasId && !valid_id($request->id)) {
    rpc_error(400, null, -32600, 'Invalid request id');
}
$id = $hasId ? $request->id : null;
$method = $request->method;
$params = property_exists($request, 'params') ? $request->params : new stdClass();
if (!is_object($params) || (property_exists($params, '_meta') && !is_object($params->_meta))) {
    if (!$hasId) {
        respond(400);
    }
    rpc_error(400, $id, -32602, 'Invalid params');
}

$headerVersion = $_SERVER['HTTP_MCP_PROTOCOL_VERSION'] ?? '';
$metaVersion = $params->_meta->{'io.modelcontextprotocol/protocolVersion'} ?? null;
if ($method === 'server/discover' ||
    ($headerVersion !== '' && !in_array($headerVersion, MCP_VERSIONS, true)) ||
    ($metaVersion !== null && !in_array($metaVersion, MCP_VERSIONS, true))) {
    if (!$hasId) {
        respond(400);
    }
    $requested = $metaVersion ?? $headerVersion;
    $details = ['supported' => MCP_VERSIONS];
    if (is_string($requested) && preg_match('/^\d{4}-\d{2}-\d{2}$/D', $requested) === 1) {
        $details['requested'] = $requested;
    }
    rpc_error(400, $id, -32022, 'Unsupported protocol version', $details);
}
if (!$hasId) {
    // Notifications have no response object, and this one changes no state.
    if ($method === 'notifications/initialized' && only_keys($params, ['_meta'])) {
        respond(202);
    }
    if ($method === 'notifications/cancelled' &&
        only_keys($params, ['_meta', 'requestId', 'reason']) &&
        valid_id($params->requestId ?? null) &&
        (!property_exists($params, 'reason') || safe_string($params->reason, 512))) {
        respond(202);
    }
    respond(400);
}

try {
    switch ($method) {
        case 'initialize':
            if (!only_keys($params, ['protocolVersion', 'capabilities', 'clientInfo', '_meta']) ||
                !safe_string($params->protocolVersion ?? null, 32) ||
                preg_match('/^\d{4}-\d{2}-\d{2}$/D', $params->protocolVersion) !== 1 ||
                !is_object($params->capabilities ?? null) ||
                !is_object($params->clientInfo ?? null) ||
                !safe_string($params->clientInfo->name ?? null, 128) ||
                !safe_string($params->clientInfo->version ?? null, 128)) {
                rpc_error(400, $id, -32602, 'Invalid initialization params');
            }
            $snapshot = load_snapshot();
            $version = in_array($params->protocolVersion, MCP_VERSIONS, true)
                ? $params->protocolVersion : MCP_VERSIONS[0];
            rpc_result($id, [
                'protocolVersion' => $version,
                'capabilities' => ['tools' => ['listChanged' => false]],
                'serverInfo' => $snapshot->serverInfo,
                'instructions' => 'Public portfolio information only. All tools are read-only.',
            ]);

        case 'ping':
            if (!only_keys($params, ['_meta'])) {
                rpc_error(400, $id, -32602, 'Invalid params');
            }
            rpc_result($id, new stdClass());

        case 'tools/list':
            // There is exactly one deterministic page; no cursor is issued.
            if (!only_keys($params, ['_meta'])) {
                rpc_error(400, $id, -32602, 'Invalid params or cursor');
            }
            rpc_result($id, ['tools' => load_snapshot()->tools]);

        case 'tools/call':
            if (!only_keys($params, ['name', 'arguments', '_meta']) ||
                !safe_string($params->name ?? null, 128) || !isset(TOOL_DATA[$params->name])) {
                rpc_error(400, $id, -32602, 'Invalid or unknown tool');
            }
            $arguments = property_exists($params, 'arguments') ? $params->arguments : new stdClass();
            if (!is_object($arguments) || !only_keys($arguments, ['language']) ||
                (property_exists($arguments, 'language') && !in_array($arguments->language, ['es', 'en'], true))) {
                rpc_error(400, $id, -32602, 'Invalid arguments');
            }
            $language = $arguments->language ?? 'es';
            $data = load_snapshot()->data->{TOOL_DATA[$params->name]}->{$language};
            rpc_result($id, [
                'content' => [['type' => 'text', 'text' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)]],
                'isError' => false,
            ]);

        default:
            rpc_error(200, $id, -32601, 'Method not found');
    }
} catch (Throwable) {
    // Internal paths, exceptions, request contents and stack traces stay private.
    rpc_error(500, $id, -32603, 'Internal error');
}

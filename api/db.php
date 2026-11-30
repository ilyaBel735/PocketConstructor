<?php

declare(strict_types=1);

/**
 * DB config for Pocket Slop.
 *
 * IMPORTANT:
 * Do not commit real credentials to public repo.
 * If possible, place this file outside public web root.
 */

$DB_HOST = 'localhost';
$DB_NAME = 'felinepaws_base';
$DB_USER = 'felinepaws_base';
$DB_PASS = 'KQw-MHw-Mpu-84J';

$DSN = 'mysql:host=' . $DB_HOST . ';dbname=' . $DB_NAME . ';charset=utf8mb4';

try {
    $pdo = new PDO($DSN, $DB_USER, $DB_PASS, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
} catch (PDOException $e) {
    // Не показываем детали наружу.
    error_log('Pocket Slop DB connection error: ' . $e->getMessage());
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok'    => false,
        'error' => 'db_unavailable'
    ]);
    exit;
}
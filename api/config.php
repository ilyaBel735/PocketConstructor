<?php
/* ============================================================
   Pocket Slop — настройки генератора.
   Этот файл никогда не отдаётся в браузер.
   ============================================================ */

return [
    'api_url'     => 'https://routerai.ru/api/v1/chat/completions',
    'api_key'     => 'sk-ATG0WFUh-rdIlbVlNgIhzZbq10LsZtZzI_KEY',
    'auth_prefix' => 'Bearer ',          // если роутер ждёт голый ключ — поставь ''
    'model'       => 'deepseek/deepseek-v4.1-flash-1017',

    'prompt_file' => __DIR__ . '/prompt.txt',

    'temperature' => 0.3,
    'max_tokens'  => 6000,
    'timeout'     => 180,
    'json_mode'   => true,               // response_format: json_object
    'rate_limit'  => 40,                 // запросов в минуту на сессию
];
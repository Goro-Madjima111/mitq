#pragma once
// WinRT event cookie for MinGW toolchains without Windows SDK EventToken.h.
typedef struct EventRegistrationToken { INT64 value; } EventRegistrationToken;

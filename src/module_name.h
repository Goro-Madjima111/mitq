static bool valid_package(const char *s) {
  size_t n = strlen(s);
  if (!n || n > 64 || isdigit((unsigned char)*s))
    return false;
  for (size_t i = 0; i < n; i++)
    if (!((s[i] >= 'a' && s[i] <= 'z') || (s[i] >= '0' && s[i] <= '9') ||
          s[i] == '_'))
      return false;
  if (n == 4 && (!strncmp(s, "com", 3) || !strncmp(s, "lpt", 3)) &&
      isdigit((unsigned char)s[3]))
    return false;
  const char *reserved[] = {"nul", "con",   "prn",    "aux",    "import", "fn",
                            "if",  "else",  "return", "repeat", "and",    "or",
                            "not", "print", "true",   "false",  NULL};
  for (int i = 0; reserved[i]; i++)
    if (!strcmp(s, reserved[i]))
      return false;
  return true;
}

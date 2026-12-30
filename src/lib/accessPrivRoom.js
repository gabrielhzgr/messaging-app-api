function hasAccessPriv(chatId, id) {
  const ids = chatId.split("||");
  const otherId = ids[0] == id ? ids[1] : ids[0];
  const allowed = ids.length == 2 && (id == ids[0] || id == ids[1]);
  return { allowed, otherId };
}

export { hasAccessPriv };

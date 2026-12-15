function hasAccessPriv(chatId, id) {
  const ids = chatId.split("||");
  return ids.length == 2 && (id == ids[0] || id == ids[1]);
}

export { hasAccessPriv };

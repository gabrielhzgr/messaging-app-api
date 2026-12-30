WITH grouped_messages AS ( SELECT *, 
CASE 
  WHEN "authorId"<"recipientId" THEN "authorId"||'||'||"recipientId"  
  ELSE "recipientId" ||'||'|| "authorId" 
END AS "chat"
FROM "Message"
WHERE  "authorId"=$1 OR "recipientId"=$1),
ranked_messages_desc AS (SELECT *, ROW_NUMBER() OVER(PARTITION BY "chat" ORDER BY "createdAt" DESC) AS "rank_newest"
FROM grouped_messages),
latest_message AS (SELECT * FROM ranked_messages_desc WHERE "rank_newest"=1),
ranked_latest AS (SELECT *, ROW_NUMBER() OVER(ORDER BY "createdAt" DESC) AS "rank_chat" FROM latest_message)
SELECT ranked_messages_desc."chat" as "chatId","author"."id"  as "authorId", "author"."name" as "authorName", 
"author"."lastName"  as "authorLastName", "author"."username" as "authorUsername", "author"."username" as "authorUsername",
"author"."profilePicUrl" as "authorProfilePicUrl", "ranked_messages_desc"."content", 
"ranked_messages_desc"."createdAt","recipient"."id"  as "recipientId", "recipient"."name" as "recipientName", 
"recipient"."lastName" as "recipientLastName", "recipient"."username" as "recipientUsername",
"recipient"."profilePicUrl" as "recipientProfilePicUrl", "ranked_messages_desc"."kind" as "kind", "ranked_messages_desc"."id" as "id"
FROM ranked_messages_desc 
JOIN ranked_latest ON ranked_latest."chat"=ranked_messages_desc."chat"
JOIN "User" AS "author" ON ranked_messages_desc."authorId" = "author"."id"
JOIN "User" AS "recipient" ON ranked_messages_desc."recipientId" = "recipient"."id"
ORDER BY ranked_latest."rank_chat" ASC, ranked_messages_desc."rank_newest" DESC;



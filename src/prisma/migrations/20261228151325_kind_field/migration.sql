/*
  Warnings:

  - You are about to drop the column `type` on the `Message` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "Kind" AS ENUM ('IMAGE', 'TEXT');

-- AlterTable
ALTER TABLE "Message" DROP COLUMN "type",
ADD COLUMN     "kind" "Kind" NOT NULL DEFAULT 'TEXT';

-- DropEnum
DROP TYPE "Type";

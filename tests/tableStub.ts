import { pgTable, serial, text } from "drizzle-orm/pg-core";

export const users = pgTable("users_test", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  password: text("password").notNull(),
  name: text("name"),
});

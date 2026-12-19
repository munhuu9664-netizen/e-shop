-- Custom migration: references to neon_auth.user (owned by Neon Auth; never created or altered here).
-- Account deletion (prompt §9): carts, wishlist and reviews cascade; orders keep their history with user_id = NULL.
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_neon_auth_user_fk"
  FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_user_id_neon_auth_user_fk"
  FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_neon_auth_user_fk"
  FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_neon_auth_user_fk"
  FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE SET NULL;

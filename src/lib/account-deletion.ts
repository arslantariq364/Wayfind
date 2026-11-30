import "server-only";
import { AVATAR_BUCKET } from "@/lib/avatars";
import { createAdminClient } from "@/lib/supabase/admin";

export type DeletionResult = {
  success: boolean;
  userId: string;
  clearedStorageFiles: number;
  error?: string;
};

/** Paginate through all storage objects in batches of 100 to avoid truncation. */
async function purgeStorageBucket(
  admin: ReturnType<typeof createAdminClient>,
  bucket: string,
  prefix: string,
): Promise<{ cleared: number; error?: string }> {
  let cleared = 0;
  try {
    while (true) {
      const { data: files, error: listError } = await admin.storage
        .from(bucket)
        .list(prefix, { limit: 100, offset: 0 });

      if (listError) {
        console.error(`[account-delete] Error listing ${bucket}/${prefix}:`, listError.message);
        return { cleared, error: listError.message };
      }
      if (!files || files.length === 0) break;

      const paths = files.map((f) => `${prefix}/${f.name}`);
      const { data: removed, error: removeError } = await admin.storage.from(bucket).remove(paths);
      if (removeError) {
        console.error(`[account-delete] Error removing ${paths.length} files from ${bucket}:`, removeError.message);
        return { cleared, error: removeError.message };
      }
      cleared += removed?.length ?? paths.length;
      if (files.length < 100) break;
    }
    return { cleared };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[account-delete] Exception cleaning bucket ${bucket} for ${prefix}:`, err);
    return { cleared, error: msg };
  }
}

/**
 * Permanently deletes all personal user data:
 *  1. Storage objects in resumes and avatars buckets (paginated in chunks of 100)
 *  2. Saved opportunities, user matches, notifications, AI insights, chat messages
 *  3. Profiles table record
 *  4. Supabase auth.users record
 *  5. Verifies complete removal from storage, profiles, and auth before reporting success
 */
export async function deleteUserAccount(
  userId: string,
  clientOverride?: ReturnType<typeof createAdminClient>,
): Promise<DeletionResult> {
  const admin = clientOverride ?? createAdminClient();
  let clearedStorageFiles = 0;

  // 1. Remove files from avatars bucket (paginated)
  const avatarPurge = await purgeStorageBucket(admin, AVATAR_BUCKET, userId);
  clearedStorageFiles += avatarPurge.cleared;
  if (avatarPurge.error) {
    return {
      success: false,
      userId,
      clearedStorageFiles,
      error: `Failed to remove avatar storage files: ${avatarPurge.error}`,
    };
  }

  // 2. Remove files from resumes bucket (paginated)
  const resumePurge = await purgeStorageBucket(admin, "resumes", userId);
  clearedStorageFiles += resumePurge.cleared;
  if (resumePurge.error) {
    return {
      success: false,
      userId,
      clearedStorageFiles,
      error: `Failed to remove resume storage files: ${resumePurge.error}`,
    };
  }

  // Verify that storage has 0 files left for both buckets
  for (const b of [AVATAR_BUCKET, "resumes"]) {
    try {
      const { data: leftover, error: checkErr } = await admin.storage.from(b).list(userId, { limit: 1 });
      if (checkErr) {
        return {
          success: false,
          userId,
          clearedStorageFiles,
          error: `Failed to verify ${b} storage cleanup: ${checkErr.message}`,
        };
      }
      if (leftover && leftover.length > 0) {
        return {
          success: false,
          userId,
          clearedStorageFiles,
          error: `Storage files remain in ${b} for user ${userId}`,
        };
      }
    } catch (err) {
      return {
        success: false,
        userId,
        clearedStorageFiles,
        error: `Storage verification failed for ${b}: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // 3. Delete database rows across tables and inspect EVERY error response
  const tableDeletes = [
    { table: "saved_opportunities", col: "user_id", optional: false },
    { table: "user_matches", col: "user_id", optional: false },
    { table: "notifications", col: "user_id", optional: false },
    { table: "ai_insights", col: "user_id", optional: false },
    { table: "chat_messages", col: "user_id", optional: true },
    { table: "profiles", col: "id", optional: false },
  ];

  for (const { table, col, optional } of tableDeletes) {
    try {
      const { error } = await admin.from(table).delete().eq(col, userId);
      if (error) {
        if (optional) {
          console.warn(`[account-delete] Note: optional table ${table} delete:`, error.message);
        } else {
          console.error(`[account-delete] Failed to delete from ${table} for ${userId}:`, error);
          return {
            success: false,
            userId,
            clearedStorageFiles,
            error: `Failed to delete from ${table}: ${error.message}`,
          };
        }
      }
    } catch (err) {
      if (optional) {
        console.warn(`[account-delete] Optional table ${table} threw:`, err);
      } else {
        console.error(`[account-delete] Exception deleting from ${table} for ${userId}:`, err);
        return {
          success: false,
          userId,
          clearedStorageFiles,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  }

  // 4. Delete user from auth.users and inspect error
  try {
    const { error: authError } = await admin.auth.admin.deleteUser(userId);
    if (authError) {
      console.error(`[account-delete] Auth deletion error for ${userId}:`, authError);
      return {
        success: false,
        userId,
        clearedStorageFiles,
        error: authError.message,
      };
    }
  } catch (err) {
    console.error(`[account-delete] Unexpected auth deletion failure for ${userId}:`, err);
    return {
      success: false,
      userId,
      clearedStorageFiles,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // 5. Active Verification: Confirm profile row, related tables, and auth user are verified deleted
  try {
    const { data: profileCheck, error: profileErr } = await admin
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle();

    if (profileErr) {
      console.error(`[account-delete] Verification query failed for ${userId}:`, profileErr);
      return {
        success: false,
        userId,
        clearedStorageFiles,
        error: `Could not verify profile deletion: ${profileErr.message}`,
      };
    }

    if (profileCheck) {
      console.error(`[account-delete] Verification failed: profile row still exists for ${userId}`);
      return {
        success: false,
        userId,
        clearedStorageFiles,
        error: "Profile record still exists after deletion attempt",
      };
    }

    for (const table of ["saved_opportunities", "user_matches", "notifications", "ai_insights"]) {
      const q = admin.from(table).select("user_id").eq("user_id", userId);
      const qAny = q as unknown as {
        limit?: (n: number) => Promise<{ data: unknown[] | null; error: { message: string } | null }>;
      };
      if (typeof qAny.limit === "function") {
        const checkRes = await qAny.limit(1);
        if (checkRes.error) {
          console.error(`[account-delete] Verification query failed on ${table} for ${userId}:`, checkRes.error);
          return {
            success: false,
            userId,
            clearedStorageFiles,
            error: `Could not verify ${table} deletion: ${checkRes.error.message}`,
          };
        }
        if (checkRes.data && (checkRes.data as unknown[]).length > 0) {
          console.error(`[account-delete] Verification failed: residual rows in ${table} for ${userId}`);
          return {
            success: false,
            userId,
            clearedStorageFiles,
            error: `Residual records remained in ${table} after deletion attempt`,
          };
        }
      }
    }

    const { data: userCheck } = await admin.auth.admin.getUserById(userId);
    if (userCheck?.user) {
      console.error(`[account-delete] Verification failed: auth.users still contains user ${userId}`);
      return {
        success: false,
        userId,
        clearedStorageFiles,
        error: "Auth account still exists after deletion attempt",
      };
    }
  } catch (err) {
    console.error(`[account-delete] Verification step threw for ${userId}:`, err);
    return {
      success: false,
      userId,
      clearedStorageFiles,
      error: `Verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return {
    success: true,
    userId,
    clearedStorageFiles,
  };
}

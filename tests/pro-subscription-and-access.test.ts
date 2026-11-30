import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAdminUser } from "../src/lib/admin-auth";
import { deleteUserAccount } from "../src/lib/account-deletion";
import { ProfileBodySchema } from "../src/app/api/profile/route";

describe("Pro Readiness, Access Control & Account Deletion Security", () => {
  it("isAdminUser verifies authorized administrator emails and denies others", () => {
    const origEnv = process.env.ADMIN_EMAIL;
    const origNodeEnv = process.env.NODE_ENV;
    try {
      process.env.ADMIN_EMAIL = "admin@wayfind.com";
      (process.env as Record<string, string>).NODE_ENV = "production";

      // Authorized email
      assert.equal(isAdminUser({ id: "user-1", email: "admin@wayfind.com" }), true);
      assert.equal(isAdminUser({ id: "user-1", email: "ADMIN@WAYFIND.COM" }), true);

      // Unauthorized email
      assert.equal(isAdminUser({ id: "user-2", email: "student@example.pk" }), false);
      assert.equal(isAdminUser(null), false);
    } finally {
      process.env.ADMIN_EMAIL = origEnv;
      (process.env as Record<string, string>).NODE_ENV = origNodeEnv;
    }
  });

  it("actual ProfileBodySchema strictly strips untrusted plan, role, and admin fields", () => {
    // Tests actual application validation schema from src/app/api/profile/route.ts
    const maliciousClientInput = {
      full_name: "Attacker",
      user_type: "student",
      skills: ["python"],
      interests: ["security"],
      preferred_categories: ["internships"],
      plan: "pro", // Untrusted attempt to elevate plan
      role: "admin",
      is_admin: true,
      open_to_remote: true,
    };

    const parsed = ProfileBodySchema.safeParse(maliciousClientInput);
    assert.equal(parsed.success, true);
    assert.equal("plan" in parsed.data, false, "plan field must not exist in parsed profile update");
    assert.equal("role" in parsed.data, false, "role field must not exist in parsed profile update");
    assert.equal("is_admin" in parsed.data, false, "is_admin field must not exist in parsed profile update");
  });

  it("deleteUserAccount paginates storage cleanup, halts on errors, and verifies deletion", async () => {
    const testUserId = "user-delete-test-123";

    // 1. Test error handling when a database table delete fails
    const mockFailingDbClient = {
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ data: [], error: null }),
        }),
      },
      from: (tableName: string) => ({
        delete: () => ({
          eq: async () => {
            if (tableName === "saved_opportunities") {
              return { error: { message: "Database connection failed" } };
            }
            return { error: null };
          },
        }),
      }),
      auth: {
        admin: {
          deleteUser: async () => ({ error: null }),
          getUserById: async () => ({ data: { user: null }, error: null }),
        },
      },
    };

    const failResult = await deleteUserAccount(testUserId, mockFailingDbClient as unknown as never);
    assert.equal(failResult.success, false);
    assert.ok(failResult.error?.includes("saved_opportunities"));

    // 2. Test error handling when storage delete fails
    const mockFailingStorageClient = {
      storage: {
        from: () => ({
          list: async () => ({ data: [{ name: "doc.pdf" }], error: null }),
          remove: async () => ({ data: null, error: { message: "Storage permission denied" } }),
        }),
      },
      from: () => ({
        delete: () => ({ eq: async () => ({ error: null }) }),
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      }),
      auth: {
        admin: {
          deleteUser: async () => ({ error: null }),
          getUserById: async () => ({ data: { user: null }, error: null }),
        },
      },
    };

    const storageFailResult = await deleteUserAccount(testUserId, mockFailingStorageClient as unknown as never);
    assert.equal(storageFailResult.success, false);
    assert.ok(storageFailResult.error?.includes("Storage permission denied"));

    // 3. Test pagination of storage files and verified cleanup (100 on page 1, 20 on page 2)
    let avatarListCalls = 0;
    let avatarFiles = [
      ...Array.from({ length: 100 }, (_, i) => ({ name: `avatar_${i}.png` })),
      ...Array.from({ length: 20 }, (_, i) => ({ name: `avatar_extra_${i}.png` })),
    ];
    let resumeFiles = [{ name: "resume.pdf" }];

    const mockClientWithStorage = {
      storage: {
        from: (bucket: string) => ({
          list: async () => {
            if (bucket === "avatars") {
              avatarListCalls++;
              const batch = avatarFiles.slice(0, 100);
              return { data: batch, error: null };
            }
            if (bucket === "resumes") {
              return { data: [...resumeFiles], error: null };
            }
            return { data: [], error: null };
          },
          remove: async (paths: string[]) => {
            if (bucket === "avatars") {
              const toRemove = new Set(paths.map((p) => p.split("/").pop()));
              avatarFiles = avatarFiles.filter((f) => !toRemove.has(f.name));
            }
            if (bucket === "resumes") {
              const toRemove = new Set(paths.map((p) => p.split("/").pop()));
              resumeFiles = resumeFiles.filter((f) => !toRemove.has(f.name));
            }
            return { data: paths, error: null };
          },
        }),
      },
      from: () => ({
        delete: () => ({
          eq: async () => ({ error: null }),
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }), // profile verified deleted
          }),
        }),
      }),
      auth: {
        admin: {
          deleteUser: async () => ({ error: null }),
          getUserById: async () => ({ data: { user: null }, error: null }), // auth user verified deleted
        },
      },
    };

    const successResult = await deleteUserAccount(testUserId, mockClientWithStorage as unknown as never);
    assert.equal(successResult.success, true);
    assert.equal(avatarListCalls >= 2, true, "Storage cleanup must paginate until page is under 100 items");
    assert.equal(successResult.clearedStorageFiles, 121); // 100 + 20 avatars + 1 resume
    assert.equal(avatarFiles.length, 0);
    assert.equal(resumeFiles.length, 0);

    // 4. Test verification failure if profile record still remains
    const mockUnverifiedClient = {
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          remove: async () => ({ data: [], error: null }),
        }),
      },
      from: () => ({
        delete: () => ({
          eq: async () => ({ error: null }),
        }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { id: testUserId }, error: null }), // Profile still exists!
          }),
        }),
      }),
      auth: {
        admin: {
          deleteUser: async () => ({ error: null }),
          getUserById: async () => ({ data: { user: null }, error: null }),
        },
      },
    };

    const unverifiedResult = await deleteUserAccount(testUserId, mockUnverifiedClient as unknown as never);
    assert.equal(unverifiedResult.success, false);
    assert.ok(unverifiedResult.error?.includes("still exists"));
  });
});

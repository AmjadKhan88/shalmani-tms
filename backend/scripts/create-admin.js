import readline from "node:readline/promises";
import { env } from "../src/config/env.js";
import { connectDB, disconnectDB } from "../src/config/db.js";
import { User } from "../src/modules/auth/user.model.js";
import { hashPassword, isStrongPassword } from "../src/utils/password.js";
import { emailSchema } from "../src/utils/validation.js";

const args = process.argv.slice(2);

function flag(name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const hasFlag = (name) => args.includes(`--${name}`);

async function question(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(prompt)).trim();
  } finally {
    rl.close();
  }
}

function hiddenQuestion(prompt) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      question(prompt).then(resolve).catch(reject);
      return;
    }

    process.stdout.write(prompt);
    const stdin = process.stdin;
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";

    const finish = (error) => {
      stdin.setRawMode?.(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          finish(new Error("Cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        value += character;
      }
    };

    stdin.on("data", onData);
  });
}

async function main() {
  const emailInput = flag("email") || env.ADMIN_EMAIL || (await question("Admin email: "));
  const parsedEmail = emailSchema.safeParse(emailInput);
  if (!parsedEmail.success) {
    throw new Error(parsedEmail.error.issues[0]?.message || "Invalid email.");
  }

  const password =
    flag("password") ||
    env.ADMIN_PASSWORD ||
    (await hiddenQuestion("Admin password (min 8 chars, letters + numbers): "));

  if (!isStrongPassword(password)) {
    throw new Error("Password must be 8-128 characters and include a letter and a number.");
  }

  const name = flag("name") || (await question("Display name [Admin]: ")) || "Admin";
  const role = flag("role") || "admin";
  if (!["admin", "accountant", "viewer"].includes(role)) {
    throw new Error("Role must be admin, accountant or viewer.");
  }

  await connectDB();
  let user = await User.findOne({ email: parsedEmail.data });
  const passwordHash = await hashPassword(password);

  if (user) {
    if (!hasFlag("update")) {
      throw new Error(
        `A user already exists for ${parsedEmail.data}. Add --update to change the password.`
      );
    }
    user.passwordHash = passwordHash;
    user.name = name;
    user.role = role;
    user.isActive = true;
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    user.lastPasswordChangeAt = new Date();
    await user.save();
    console.info(`Updated admin/user: ${parsedEmail.data} (${role})`);
  } else {
    user = await User.create({
      name,
      email: parsedEmail.data,
      passwordHash,
      role,
      isActive: true,
    });
    console.info(`Created admin/user: ${parsedEmail.data} (${role})`);
  }
}

main()
  .then(async () => {
    await disconnectDB();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error("[create-admin]", error.message);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });

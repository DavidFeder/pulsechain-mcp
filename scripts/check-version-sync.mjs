/**
 * Keep publish surfaces on one version.
 * package.json, package-lock.json, server.json, SERVER_VERSION, and the
 * docker-compose image tag must match. mcpName must match server.json name.
 */
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const server = JSON.parse(readFileSync("server.json", "utf8"));
const constants = readFileSync("src/constants.ts", "utf8");
const compose = readFileSync("docker-compose.yml", "utf8");

const version = pkg.version;
const errors = [];

function fail(message) {
  errors.push(message);
}

if (lock.version !== version) {
  fail(`package-lock.json version is ${lock.version}, expected ${version}`);
}
if (lock.packages?.[""]?.version !== version) {
  fail(
    `package-lock.json packages[""].version is ${lock.packages?.[""]?.version}, expected ${version}`,
  );
}

if (server.version !== version) {
  fail(`server.json version is ${server.version}, expected ${version}`);
}
if (server.name !== pkg.mcpName) {
  fail(`server.json name ${server.name} != package.json mcpName ${pkg.mcpName}`);
}

const npmPackage = Array.isArray(server.packages)
  ? server.packages.find((entry) => entry.registryType === "npm")
  : undefined;
if (!npmPackage) {
  fail("server.json is missing an npm package entry");
} else {
  if (npmPackage.version !== version) {
    fail(`server.json npm package version is ${npmPackage.version}, expected ${version}`);
  }
  if (npmPackage.identifier !== pkg.name) {
    fail(
      `server.json npm identifier ${npmPackage.identifier} != package name ${pkg.name}`,
    );
  }
  const envVars = Array.isArray(npmPackage.environmentVariables)
    ? npmPackage.environmentVariables
    : [];
  for (const name of [
    "ETHEREUM_RPC_URLS",
    "ETHEREUM_RPC_URL",
    "ETHEREUM_EXPLORER_API",
    "ETHEREUM_EXPLORER_API_KEY",
  ]) {
    if (!envVars.some((entry) => entry.name === name)) {
      fail(`server.json is missing environment variable ${name}`);
    }
  }
  const explorerKey = envVars.find(
    (entry) => entry.name === "ETHEREUM_EXPLORER_API_KEY",
  );
  if (explorerKey && explorerKey.isSecret !== true) {
    fail("ETHEREUM_EXPLORER_API_KEY must set isSecret true");
  }
}

const serverVersion = constants.match(
  /export const SERVER_VERSION = "([^"]+)"/,
);
if (!serverVersion) {
  fail("SERVER_VERSION assignment not found in src/constants.ts");
} else if (serverVersion[1] !== version) {
  fail(`SERVER_VERSION is ${serverVersion[1]}, expected ${version}`);
}

const image = `image: pulsechain-mcp:${version}`;
if (!compose.includes(image)) {
  fail(`docker-compose.yml is missing "${image}"`);
}

if (errors.length > 0) {
  console.error("version sync failed:");
  for (const message of errors) console.error(`- ${message}`);
  process.exit(1);
}

console.log(`version sync ok (${version})`);

import { insertLog } from "./database.js";

export function createLogger(orderId = null) {
  return {
    info: (message) => insertLog("INFO", message, orderId),
    success: (message, confirmation = null) => insertLog("SUCCESS", message, orderId, confirmation),
    error: (message) => insertLog("ERROR", message, orderId),
  };
}

import { insertLog } from "./database.js";

export function createLogger(orderId = null) {
  return {
    info: (message) => insertLog("INFO", message, orderId),
    success: (message, orderCode = null) => insertLog("SUCCESS", message, orderId, orderCode),
    error: (message) => insertLog("ERROR", message, orderId),
  };
}

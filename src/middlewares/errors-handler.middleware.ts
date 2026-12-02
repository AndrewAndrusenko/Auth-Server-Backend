import { Response, Request, NextFunction } from "express";
import { AppError } from "../utils/app-error";
import { loggerPino } from "../modules/logger-module";
const pinoLogger = loggerPino.child({ml:"errorHandler"})
export function errorHandler(
  error:any,
  req:Request,
  res:Response,
  next:NextFunction
):void {
  let statusCode = 500;
  let errName = "INTERNAL_SERVER_ERROR"
  let errMsg = error?.message || "An unexpected error occurred."
  let errStack:any = undefined;
  let appStack:any = undefined;
  let writeLog = true
  if (error instanceof AppError) {
    let appError = error as AppError
    errName = appError.code;
    statusCode = appError.statusCode;
    errMsg = appError.message;
    writeLog = appError.logging
    appStack = appError.appStack
  }
  writeLog? pinoLogger.error({err_name:errName,fn:'errorHandler',msg:errMsg}) : null;
  res.status(statusCode).json({
    errorResponse:{
      name:errName,
      message:errMsg,
      path:req.originalUrl,
      timestamp: new Date().toISOString(),
      ...(errStack && {stack:errStack}),
      ...(appStack && {appstack:appStack})
    }
  })
}
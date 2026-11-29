import { Error_Code, SERVER_ERRORS } from "../types/errors-model";

export class AppError extends Error {
  public readonly code:Error_Code;
  public readonly statusCode:number;
  public readonly logging:boolean;
  public readonly appStack:any;
  constructor (code:Error_Code, logging?: boolean, appStack?:any, customMsg?:string) {
    const errData = SERVER_ERRORS.get(code) || {code:500, errMessage:'Unknown Error'}
    super(customMsg||errData.errMessage)
    this.code = code;
    this.statusCode = errData?.code;
    this.appStack = appStack
    this.logging = logging === undefined? true : logging
    // Fixes the prototype chain so 'instanceof AppError' works correctly in TypeScript/ES6
    Object.setPrototypeOf(this,new.target.prototype)
    // Captures the stack trace and hides this constructor from the call log for cleaner debugging
    Error.captureStackTrace(this,this.constructor)
  }
}
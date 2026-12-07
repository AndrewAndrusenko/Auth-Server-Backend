import { ObjectId } from "mongodb";
import { catchError, EMPTY, map, of, switchMap, take, throwError } from "rxjs";
import { jwtSetAll,  saveRefreshToStore, deleteRefreshToken, clearCookiesJWTTokens, setCookiesJWT_Tokens } from "./jwt-module";
import { NextFunction, Request, Response } from "express";
import { basename } from "path";
import { IUser } from "../types/shared-models";
import { SERVER_ERRORS } from "../types/errors-model";
import { loggerPino } from "./logger-module";
import { hashUserPassword, verifyUserPassword } from "./auth-hash-module";
import { mongoClient } from "../bin/auth-server";
import { rxjsHandler } from "../middlewares/rxjs.middleware";
import { AppError } from "../utils/app-error";
import crypto from 'crypto';
import { EmailService, IConfirmEmailParams } from "./email-module";
const localLogger = loggerPino.child({ ml: basename(__filename) });

export function logInUser(req: Request, res: Response, next:NextFunction) {
  let userFromUI = req.body as IUser;
  rxjsHandler(req, res, next, () => 
    mongoClient.findUser(userFromUI).pipe(
      switchMap((user) => user === null? throwError(() => new AppError("INCORRECT_USER",false)) : of(user)),
      switchMap((user) =>  
        user?.emailConfirmed === true ? 
          of(user) : 
          throwError(() => new AppError("EMAIL_NOT_CONFIRMED", false, {email:user.email, userId:user.userId,_id:user._id}))
      ),
      switchMap((user) => verifyUserPassword(userFromUI.password, user)),
      switchMap((userPassword) =>userPassword.passwordConfirmed? of(userPassword.userData): throwError(() => new AppError('INCORRECT_PASSWORD', false))),
      switchMap((user) => jwtSetAll({_id: user._id as ObjectId, userId: user.userId, role: user.role})),
      switchMap((jwtInfoToken) =>  saveRefreshToStore({ ...jwtInfoToken,  timeSaved: new Date().toLocaleString()})),
    ),
    (jwtInfoToken, res) => {
      res = setCookiesJWT_Tokens(res, jwtInfoToken.jwt, jwtInfoToken.refreshToken);
      res.send(jwtInfoToken);
      localLogger.info({fn: "logInUser", msg: "success",  user: userFromUI.userId});
    }
  );
}
export function logOutUser(req: Request, res: Response, next: NextFunction) {
  res = clearCookiesJWTTokens(res);
  rxjsHandler(req, res, next, () =>
    deleteRefreshToken(req, res)
      .pipe(
        catchError((err) => throwError(() => err))
      ),
      (data) => {
        res.send({ userId: req.body.userId, logout: data.deleted });
        localLogger.info({
          fn: "logOutUser",
          msg: "success",
          user: req.body.userId,
        });
      });
}
export function signUpNewUser(req: Request, res: Response, next:NextFunction) {
  let newUser = req.body as IUser & {link:string};
  const emailToken = crypto.randomBytes(32).toString('hex')
  newUser.token = emailToken
  const emailData: IConfirmEmailParams = {
    emailUser: newUser.email,
    confirmLink: newUser.link,
    type: 'emailConfirmationMail',
  }
  rxjsHandler(req, res, next, () => 
    hashUserPassword(newUser.password)
      .pipe(
        switchMap((hashPassword) => mongoClient.addUser({ ...newUser, password: hashPassword })),
        switchMap((data) => {
          const service = EmailService.getInstance()
          emailData.confirmLink = `${emailData.confirmLink}${data.insertedId}/${emailToken}` 
          return service.sendMessage(emailData).pipe(
            map(()=>({"_id":data.insertedId,email:newUser.email})),
            catchError(err=> throwError(()=>(new AppError(
              'EMAIL_NOT_CONFIRMED',
              true,
              ({
                ...err,
                "_id":data.insertedId,
                email:newUser.email
              }),
              'New user has been created!\nError: Sending email confirmation message:' + err?.message)
            ))
          )
         )
        }),
        catchError((err) => {
          localLogger.error({ fn: "signUpNewUser", msg: err.message });
          return throwError(() => err);
        }),
      ), (data) => {
        res.send(data)
        localLogger.info({fn: "signUpNewUser", msg: "success", user: newUser.userId});
      });
}
export function resendEmailConfirm(req: Request, res: Response, next:NextFunction) {
  let userData = req.body as Pick<IUser,'_id'|'email'|'token'> & {link:string};
  const emailToken = crypto.randomBytes(32).toString('hex')
  userData.token = emailToken
  const emailData: IConfirmEmailParams = {
    emailUser: userData.email,
    confirmLink: userData.link,
    type: 'emailConfirmationMail',
  }
  rxjsHandler(req, res, next, () => 
    mongoClient.updateUser(userData)
      .pipe(
        switchMap((data) => {
          const service = EmailService.getInstance()
          emailData.confirmLink = `${emailData.confirmLink}${userData._id}/${emailToken}` 
          return service.sendMessage(emailData)
         }),
        catchError((err) => {
          localLogger.error({ fn: "resendEmailConfirm", msg: err.message });
          return throwError(() => err);
        }),
      ), (data) => {
        res.send(data)
        localLogger.info({fn: "resendEmailConfirm", msg: "success", user: userData._id?.toString()});
      });
}
export function getUserData(req: Request, res: Response) {
  let userData = (req as any)?.user || {};
  res.send(userData);
}
export function updateUserData(req: Request, res: Response) {
  let newUser = req.body as IUser;
  mongoClient
    .updateUser(newUser)
    .pipe(
      take(1),
      catchError((e) => {
        res.status(SERVER_ERRORS.get("INTERNAL_ERROR")!.code).send(e);
        return EMPTY;
      }),
    )
    .subscribe((data) => {
      res.send(data);
      localLogger.info({fn: "updateUserData", msg: JSON.stringify(newUser), user: newUser.userId});
    });
}
export function findAllUserData(req: Request, res: Response) {
  mongoClient
    .findAllUsers()
    .pipe(
      take(1),
      catchError((e) => {
        res.status(SERVER_ERRORS.get("INTERNAL_ERROR")!.code).send(e);
        return EMPTY;
      }),
    )
    .subscribe((data) => res.send(data));
}

export function deleteUser(req: Request, res: Response) {
  mongoClient
    .deleteUser(req.body.userId)
    .pipe(
      take(1),
      catchError((e) => {
        res.status(SERVER_ERRORS.get("INTERNAL_ERROR")!.code).send(e);
        return EMPTY;
      }),
    )
    .subscribe((data) => {
      res.send(data);
      localLogger.info({ fn: "deleteUser",  msg: data?.deletedCount ? "success" : "fail", user: req.body.userId});
    });
}

export function iniResetPassword(req: Request, res: Response,next:NextFunction) {
  const reqData = req.body as { email: string, link: string };
  const passwordToken = crypto.randomBytes(32).toString('hex')
  const emailData: IConfirmEmailParams = {
    emailUser: reqData.email,
    confirmLink: reqData.link,
    type: 'PasswordRestMail',
  }
  rxjsHandler(req,res,next,() =>
    mongoClient
      .setResetPasswordToken(reqData.email, passwordToken)
      .pipe(
        switchMap((data) => {
          const service = EmailService.getInstance()
          emailData.confirmLink = `${emailData.confirmLink}${data?._id}/${passwordToken}` 
          return service.sendMessage(emailData)
         }),
        catchError((err) => {
          localLogger.error({ fn: "resendEmailResetPassowrd", msg: err.message });
          return throwError(() => err);
        })
      ),
    (data) => {
      res.send(reqData);
      localLogger.info({ fn: "setResetPasswordToken", msg: 'new token has been sent', user: reqData?.email});
    });
}

export function setNewPassword(req: Request, res: Response) {
  let data = req.body as { id: string; token: string; password: string };
  hashUserPassword(data.password)
    .pipe(
      take(1),
      switchMap((hashedPassword) =>mongoClient.resetPassword(data.id, data.token, hashedPassword)),
      catchError((err) => {
        res.status(SERVER_ERRORS.get("INTERNAL_ERROR")!.code).send(err);
        return EMPTY;
      }),
    )
    .subscribe((data) => {
      res.send(data);
      localLogger.info({
        fn: "setNewPassword",
        msg: data ? "success" : `failed for token ${req.body.token}`,
        user: req.body.id,
      });
    });
}
export function confirmEmailAddress(req: Request, res: Response) {
  mongoClient
    .confirmEmail(req.body)
    .pipe(
      take(1),
      switchMap((updateResult) => of(updateResult.modifiedCount !== 0 || updateResult.matchedCount !== 0)),
      catchError((err) => {
        res.status(SERVER_ERRORS.get("INTERNAL_ERROR")!.code).send(err);
        localLogger.error({fn: "confirmEmailAddress", user: req.url, msg: err.message});
        return EMPTY;
      }),
    )
    .subscribe((data) => {
      res.send(data);
      localLogger.info({fn: "confirmEmailAddress", msg: data ? "success" : "fail", user: req.body.id || "0"});
    });
}
//VALIDATORS
export function checkEmailUnique(req: Request, res: Response) {
  mongoClient
    .checkEmailUnique((req.query as { email: string }).email)
    .pipe(
      take(1),
      catchError((err) => {
        res.status(SERVER_ERRORS.get("INTERNAL_ERROR")!.code).send(err);
        localLogger.error({fn: "checkEmailUnique", msg: err.message, user: (req.query as { userId: string }).userId});
        return EMPTY;
      }),
    )
    .subscribe((data) => res.send(data));
}
export function checkUserIdUnique(req: Request, res: Response) {
  mongoClient
    .checkUserIdUnique((req.query as { userId: string }).userId)
    .pipe(
      take(1),
      catchError((err) => {
        res.status(SERVER_ERRORS.get("INTERNAL_ERROR")!.code).send(err);
        localLogger.error({fn: "checkUserIdUnique", msg: err.message, user: (req.query as { userId: string }).userId});
        return EMPTY;
      }),
    )
    .subscribe((data) => res.send(data));
}
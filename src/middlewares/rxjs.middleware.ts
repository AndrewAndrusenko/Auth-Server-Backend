import { NextFunction, Response, Request } from "express";
import { catchError, EMPTY, Observable, take, timeout } from "rxjs";

export function rxjsHandler<T> (
  req:Request,
  res:Response,
  next:NextFunction,
  streamFactory:() => Observable<T>,
  onSuccess: (data:T, res:Response) => void = (data,res) => res.send(data)
) {
  const subscription = streamFactory().pipe(
    take(1),
    timeout(15000),
    catchError(err=> {
      next(err);
      return EMPTY;
    })
  ).subscribe({
    next: (data) => onSuccess (data,res),
    error: (err) => next(err)
  })
  res.on('finish',() => subscription.closed === false? subscription.unsubscribe() : null)
  req.socket.on('close', () => {subscription.closed === false? subscription.unsubscribe() : null});
}
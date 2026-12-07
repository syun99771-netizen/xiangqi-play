// SPDX-License-Identifier: GPL-3.0-or-later
import {probeEndgameGuide} from './engine/src/endgame-guide.js';
import {preparePosition} from './engine/src/sdk/core.js';
import {Search, MATE} from './engine/src/search-public-b562.js';
import {Board,moveToUci} from './engine/src/board.js';
import {withPublicSearchCapabilities} from './engine/src/public-search-capabilities.js';
import {BENCHMARK_PROFILE, benchmarkRequest, configureBenchmarkBoard} from './engine/experimental/cc0-portable-public-b562-v2/profile.mjs';
export const ALG_PROFILE = Object.freeze({...BENCHMARK_PROFILE,id:'ALG-r6',expectedModelSha256:null,valueNeuralEnabled:false,valueEvaluator:'handcrafted-v1'});
const proto=Board.prototype, nativeLegal=proto.generateLegalMoves, nativeFast=proto.generateLegalMovesFast,
  nativeAttacked=proto.isAttackedFast, nativeCheck=proto.inCheck, nativePseudo=proto.generatePseudoMoves,
  firstLegal=proto.hasLegalMoveFast, nativeSearchMoves=Search.prototype.legalMoves;
/**
 * Retain one player per game to match the frozen Search/TT lifetime.
 * Caller owns complete legal history, limits, adjudication and config.restore().
 */
function createAlgorithmPlayer(board, {clock, timeBasis, rootPvs = false} = {}) {
  const authentic = Object.getPrototypeOf(board)===proto &&
    !Object.hasOwn(board,'generateLegalMoves')&&!Object.hasOwn(board,'isAttacked')&&
    board.generateLegalMoves===nativeLegal && board.generateLegalMovesFast===nativeFast &&
    board.isAttackedFast===nativeAttacked && board.inCheck===nativeCheck &&
    board.generatePseudoMoves===nativePseudo;
  const config = configureBenchmarkBoard(board, 'baseline');
  try {
    const search = new Search({...config.searchOptions, retainCompletedRootWin:true, rootPvs, clock, timeBasis, reuseBridgeNonRepeat:true, captureBoundRepeatScan:true, moveOrderWorkspace:"stable-insertion-v1", retainCompletedRootRescue:true});
    if(authentic){
      const boundLegal=board.generateLegalMoves,boundAttack=board.isAttacked;
      search.qsearchLegalExistence=(self,ply)=>self.board===board&&!self.options.typedMoveBuffers&&self.legalMoves===nativeSearchMoves&&
        board.generateLegalMoves===boundLegal&&board.isAttacked===boundAttack&&board.inCheck===nativeCheck&&
        board.generatePseudoMoves===nativePseudo ? firstLegal.call(board) : undefined;
    }
    return {config,search};
  } catch (error) {config.restore(); throw error;}
}

/** One-shot profile search, not a retained match session or native referee. */
export function runAlgorithmSearch(input, {onInfo = () => {}, stopFlag, rootPvs = false} = {}) {
  if (typeof onInfo !== 'function') throw new TypeError('onInfo must be a function');
  const prepared = preparePosition(benchmarkRequest(input));
  const {requestId, board, origin, limits, judge, context: rootContext} = prepared;
  const context = withPublicSearchCapabilities(rootContext);
  const profile = rootPvs ? {...ALG_PROFILE,id:'ALG-root-pvs-probe',searchOptions:{...ALG_PROFILE.searchOptions,rootPvs:true}} : ALG_PROFILE;
  if (context.adjudication.terminal) {
    const {winner, reason} = context.adjudication;
    return {type: 'result', requestId, status: 'terminal', terminal: true, move: null, pv: [],
      score: winner === 0 ? 0 : winner === board.turn ? MATE : -MATE,
      depth: 0, nodes: 0, time: 0, reason, context, profile};
  }
  // Preparation/referee/model authentication remain authoritative. The table is
  // a root policy proof, never a TT bound, mate score, or a completed search layer.
  const guideStart = performance.now();
  const guideBudget = limits.movetime ?? 1000;
  let guideStop = null;
  const guideStopped = () => {
    if (stopFlag && Atomics.load(stopFlag, 0)) guideStop = 'external';
    else if (performance.now() - guideStart >= guideBudget) guideStop = 'time';
    return guideStop !== null;
  };
  const proof = probeEndgameGuide(prepared, guideStopped);
  if (proof) {
    const result = {type:'result', requestId, status:'proven-endgame', terminal:false,
      move:proof.move, pv:[proof.move], score:null, depth:0, nodes:0,
      time:Math.round(performance.now()-guideStart), proof,
      stopped:false, stopReason:null, completionReason:'endgame-proof',
      completedIterations:[], context, profile};
    onInfo({...result,type:'info',pv:[...result.pv]});
    if (guideStopped()) {result.stopped=true;result.stopReason=guideStop;result.completionReason=null;}
    return result;
  }
  if (guideStop) return {type:'result',requestId,status:'budget-exhausted',terminal:false,
    move:null,pv:[],score:null,depth:0,nodes:0,time:Math.round(performance.now()-guideStart),
    stopped:true,stopReason:guideStop,completionReason:null,completedIterations:[],context,profile};
  const player = createAlgorithmPlayer(board, {rootPvs});
  try {
    const result = player.search.run(board, {...limits, stopFlag, gameHistory: judge.states,
      historyComplete: true, historyOriginFEN: origin,
      onInfo: info => onInfo({type: 'info', requestId, ...info, pv: info.pv.map(moveToUci), context, profile})});
    return {...result, type: 'result', requestId,
      status: result.forcedWin ? 'forced-win-found' : result.rootRescue ? 'provisional-root-rescue' : result.depth > 0 ? 'completed-iteration' : 'budget-exhausted', terminal: false,
      ...(result.forcedWin?{forcedWin:{...result.forcedWin,move:moveToUci(result.forcedWin.move)}}:{}),
      ...(result.rootRescue?{rootRescue:{...result.rootRescue,move:moveToUci(result.rootRescue.move),rejectedMove:moveToUci(result.rootRescue.rejectedMove)}}:{}),
      move: result.move === null ? null : moveToUci(result.move), pv: result.pv.map(moveToUci), context, profile};
  } finally {player.config.restore();}
}

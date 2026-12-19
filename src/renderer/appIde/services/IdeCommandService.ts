import { AppServices } from "@renderer/abstractions/AppServices";
import { MessengerBase } from "@messaging/MessengerBase";
import { AppState } from "@state/AppState";
import { Store } from "@state/redux-light";
import { IIdeCommandService } from "../../abstractions/IIdeCommandService";
import { IdeCommandContext } from "../../abstractions/IdeCommandContext";
import { CommandArgumentInfo, IdeCommandInfo } from "../../abstractions/IdeCommandInfo";
import { IdeCommandResult } from "../../abstractions/IdeCommandResult";
import { ValidationMessage } from "../../abstractions/ValidationMessage";
import { ValidationMessageType } from "../../abstractions/ValidationMessageType";
import { IOutputBuffer } from "../ToolArea/abstractions";
import { OutputPaneBuffer } from "../ToolArea/OutputPaneBuffer";
import { parseCommand } from "./command-parser";
import { extractArguments, IdeCommandBase, NoCommandArgs, splitRawTail } from "./ide-commands";
import { MessageSource } from "@common/messaging/messages-core";
import { machineRegistry } from "@common/machines/machine-registry";
import { createMainApi } from "@common/messaging/MainApi";
import { createEmuApi } from "@common/messaging/EmuApi";
import { t } from "@common/i18n/i18n";

const MAX_HISTORY = 1024;

class IdeCommandService implements IIdeCommandService {
  private readonly _commands: IdeCommandInfo[] = [];
  private readonly _buffer = new OutputPaneBuffer();
  private _history: string[] = [];
  private _appServices: AppServices;

  /**
   * Initializes the interactive command registry
   */
  constructor(
    private readonly store: Store<AppState>,
    private readonly messenger: MessengerBase,
    private readonly messageSource: MessageSource
  ) {
    this.registerCommand(new ExitCommand());
    this.registerCommand(new HelpCommand());
  }

  /**
   * Gets the command with the specified index from the command history
   * @param index Command index
   */
  getCommandFromHistory(index: number): string {
    return this._history[index];
  }

  /**
   * Gets the length of the command history
   */
  getCommandHistoryLength(): number {
    return this._history?.length ?? 0;
  }

  /**
   * Clears the command history
   */
  clearHistory(): void {
    this._history.length = 0;
  }

  /**
   * Sets the app services instance
   * @param appServices AppServices instance to use with commands
   */
  setAppServices(appServices: AppServices): void {
    this._appServices = appServices;
  }

  /**
   * Registers a command
   * @param command Command to register
   */
  registerCommand(command: IdeCommandInfo): void {
    if (this.getCommandInfo(command.id)) {
      throw new Error(`Command with ID ${command.id} has already been registered.`);
    }
    this._commands.push(command);
  }

  /**
   * Retrieves all registered commands
   */
  getRegisteredCommands(): IdeCommandInfo[] {
    return this._commands.slice(0);
  }

  /**
   * Gets the information about the command with the specified ID
   * @param id Command identifier
   * @returns Command information, if found; otherwise, undefined
   */
  getCommandInfo(id: string): IdeCommandInfo | undefined {
    return this._commands.find((c) => c.id === id);
  }

  /**
   * Gets the information about the command with the specified ID or alias
   * @param idOrAlias
   * @returns Command information, if found; otherwise, undefined
   */
  getCommandByIdOrAlias(idOrAlias: string): IdeCommandInfo | undefined {
    return this._commands.find(
      (c) => c.id === idOrAlias || (c.aliases && c.aliases.some((a) => a === idOrAlias))
    );
  }

  /**
   * Executes the specified command line
   * @param command Command to execute
   * @param buffer Optional output buffer
   * @param useHistory Add the command to the history
   * @param interactiveContex Indicates that the command is executed in interactive context
   */
  async executeInteractiveCommand(
    command: string,
    buffer?: IOutputBuffer,
    useHistory = true,
    interactiveContex = true
  ): Promise<IdeCommandResult> {
    // --- Create a buffer if that does not exists
    buffer ??= new OutputPaneBuffer();

    // --- Add command to history
    if (useHistory) {
      this._history.push(command);
      if (this._history.length > MAX_HISTORY) {
        this._history = this._history.slice(1);
      }
    }

    // --- A command with a raw-tail option (`bp-set ... -if <condition>`) is cut there first: the
    // --- tokenizer would mangle the tail, so it never sees it.
    const rawTailOption = this.getCommandByIdOrAlias(command.trim().split(/\s+/)[0] ?? "")
      ?.argumentInfo?.rawTailOption;
    const rawSplit = rawTailOption ? splitRawTail(command, rawTailOption) : undefined;

    // --- Command must be syntactically valid
    const tokens = parseCommand(rawSplit ? rawSplit.head : command);
    if (tokens.length === 0) {
      // --- No token, no command to execute
      return {
        success: false,
        finalMessage: t("commands.common.cannotParse", { command })
      };
    }

    // --- Test if command is registered
    const commandId = tokens[0].text;
    const commandInfo = this.getCommandByIdOrAlias(tokens[0].text);
    if (!commandInfo) {
      const finalMessage = t("commands.common.unknownCommand", { command: commandId });
      buffer.color("bright-red");
      buffer.writeLine(finalMessage);
      buffer.resetStyle();
      return {
        success: false,
        finalMessage
      };
    }

    // --- Allow if the command can be executed interactively
    if (!!commandInfo.noInteractiveUsage && interactiveContex) {
      const finalMessage = t("commands.common.notInteractive", { command: commandId });
      buffer.color("bright-red");
      buffer.writeLine(finalMessage);
      buffer.resetStyle();
      return {
        success: false,
        finalMessage
      };
    }

    // --- Execute the registered command
    const machineId = this.store.getState().emulatorState?.machineId;
    const machineInfo = machineRegistry.find((m) => m.machineId === machineId);
    const context: IdeCommandContext = {
      commandtext: command,
      machineInfo,
      store: this.store,
      argTokens: tokens.slice(1),
      output: buffer,
      service: this._appServices,
      messenger: this.messenger,
      messageSource: this.messageSource,
      emuApi: createEmuApi(this.messenger),
      mainApi: createMainApi(this.messenger)
    };

    // --- Check if the command is a new style command or not
    let commandResult: IdeCommandResult;
    if (commandInfo.argumentInfo) {
      // --- New style commands: validate the arguments
      let validationMessages: ValidationMessage[];

      const args = extractArguments(context.argTokens, commandInfo.argumentInfo);
      if (rawSplit && !Array.isArray(args)) {
        args[rawTailOption!] = rawSplit.tail;
      }
      if (Array.isArray(args)) {
        validationMessages = args.map((a) => ({
          type: ValidationMessageType.Error,
          message: a
        }));
      } else if (commandInfo.validateCommandArgs) {
        // --- Argument parsing successful, carry out additional validation
        validationMessages = await commandInfo.validateCommandArgs(context, args);
      }

      // --- Argument validation successful?
      if (validationMessages && validationMessages.length > 0) {
        // --- There are argument issues
        validationMessages.push(...commandInfo.usageMessage());
        context.service.ideCommandsService.displayTraceMessages(validationMessages, context);
        // --- Sign validation error
        return {
          success: false,
          finalMessage: validationMessages[0].message
        };
      } else {
        // --- Check if this command requires an open Klive project
        if (commandInfo.requiresProject && !context.store.getState().project?.isKliveProject) {
          buffer.color("bright-red");
          buffer.writeLine(t("commands.common.requiresProject"));
          buffer.resetStyle();
          return { success: false };
        }

        // --- Arguments, ok; execute the command
        commandResult = await runCommand(() => commandInfo.execute(context, args));
      }
    } else {
      // --- Old type commands
      commandResult = await runCommand(() => commandInfo.execute(context));
    }
    if (commandResult.success) {
      if (commandResult.finalMessage) {
        if (commandResult.finalMessage.startsWith("$W:")) {
          buffer.color("yellow");
          buffer.writeLines(commandResult.finalMessage.substring(3));
          buffer.resetStyle();
        } else {
          buffer.color("bright-green");
          buffer.writeLines(commandResult.finalMessage);
          buffer.resetStyle();
        }
      }
    } else {
      buffer.color("bright-red");
      buffer.writeLines(commandResult.finalMessage ?? t("commands.common.failed"));
      buffer.resetStyle();
    }
    return commandResult;
  }

  /**
   * Executes the specified command line
   * @param command Command to execute
   * @param buffer Optional output buffer
   */
  executeCommand(command: string, buffer?: IOutputBuffer): Promise<IdeCommandResult> {
    return this.executeInteractiveCommand(command, buffer, false, false);
  }

  /**
   * Displays the specified trace messages
   * @param messages Trace messages to display
   * @param context Context to display the messages in
   */
  displayTraceMessages(messages: ValidationMessage[], context: IdeCommandContext): void {
    for (var trace of messages) {
      context.output.color(
        trace.type === ValidationMessageType.Error
          ? "bright-red"
          : trace.type === ValidationMessageType.Warning
            ? "yellow"
            : "bright-blue"
      );
      context.output.writeLine(trace.message);
    }
  }

  /**
   * Gets the output buffer of the interactive commands
   */
  getBuffer(): IOutputBuffer {
    return this._buffer;
  }
}

type HelpArgs = {
  filter?: string;
};

/**
 * Display interactive commands help
 */
class HelpCommand extends IdeCommandBase<HelpArgs> {
  readonly id = "help";
  get description() {
    return t("commands.help.description");
  }
  readonly usage = "help [<command>]";
  readonly aliases = ["?", "-?", "-h"];
  readonly argumentInfo: CommandArgumentInfo = {
    optional: [
      {
        name: "filter"
      }
    ]
  };

  /**
   * Executes the command within the specified context
   */
  async execute(context: IdeCommandContext, args: HelpArgs): Promise<IdeCommandResult> {
    let count = 0;
    const cmdSrv = context.service.ideCommandsService;
    const selectedCommands: IdeCommandInfo[] = args.filter
      ? cmdSrv
          .getRegisteredCommands()
          .filter(
            (cmd) =>
              cmd.id.toLowerCase().includes(args.filter.toLowerCase()) ||
              cmd.aliases.some((a) => a.toLowerCase().includes(args.filter.toLowerCase()))
          )
      : cmdSrv.getRegisteredCommands();
    const out = context.output;
    out.color("bright-blue");
    out.writeLine(t("commands.help.title"));
    out.writeLine();
    selectedCommands
      .sort((a, b) => (a.id > b.id ? 1 : a.id < b.id ? -1 : 0))
      .forEach((ci) => {
        out.color(ci.noInteractiveUsage ? "magenta" : "bright-magenta");
        out.bold(true);
        out.write(`${ci.id}`);
        out.bold(false);
        if ((ci.aliases ?? []).length > 0) {
          out.write(` (${ci.aliases.join(", ")})`);
        }
        if (ci.noInteractiveUsage) {
          out.color("cyan");
          out.write(t("commands.help.nonInteractive"));
        }
        context.output.color("bright-blue");
        context.output.write(`: `);
        context.output.writeLine(ci.description);
        if (ci.usage) {
          // Normalize usage (string | string[]) to an array of lines.
          const toLines = (u: string | string[]): string[] => {
            const arr = Array.isArray(u) ? u : [u];
            const outLines: string[] = [];
            for (const part of arr) {
              const text = (part ?? "").replace(/\\n/g, "\n");
              outLines.push(...text.split("\n"));
            }
            return outLines.filter((l) => l !== undefined);
          };

          const lines = toLines(ci.usage);
          if (lines.length > 0) {
            context.output.writeLine(t("commands.help.usageLine", { usage: lines[0] }));
            const indent = "  ".replace(/./g, " "); // keep alignment for subsequent lines
            for (let i = 1; i < lines.length; i++) {
              context.output.writeLine(`${indent}${lines[i]}`);
            }
          }
        }
        count++;
      });
    return {
      success: true,
      finalMessage: t("commands.help.displayed", { count })
    };
  }
}

/**
 * Exits the IDE
 */
class ExitCommand extends IdeCommandBase<NoCommandArgs> {
  readonly id = "exit";
  // --- Quits Klive: never through automation (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` T5)
  readonly automation = "deny" as const;
  get description() {
    return t("commands.exit.description");
  }
  readonly usage = "exit";

  async execute(context: IdeCommandContext): Promise<IdeCommandResult> {
    context.mainApi.exitApp();
    return { success: true, finalMessage: t("commands.exit.farewell") };
  }
}

/**
 * Creates an interactive commands service instance
 * @param dispatch Dispatch function to use
 * @returns Interactive commands service instance
 */
/**
 * Runs a command and turns an error it throws into a failed result, so the error is printed like any other failure
 * and the caller (the Commands panel, a toolbar's Run) finishes. A rejection that crossed a process boundary arrives
 * as "Error: Error: <message>"; the user sees only the message.
 */
async function runCommand(execute: () => Promise<IdeCommandResult>): Promise<IdeCommandResult> {
  try {
    return await execute();
  } catch (err) {
    const text = String(err instanceof Error ? err.message : err).replace(/^(\s*Error:\s*)+/, "");
    return { success: false, finalMessage: text || undefined };
  }
}

export function createInteractiveCommandsService(
  store: Store<AppState>,
  messenger: MessengerBase,
  messageSource: MessageSource
) {
  return new IdeCommandService(store, messenger, messageSource);
}

/**
  * CommandChannel Object — SCRIPTED REPLAY VARIANT
  *
  * This is a drop-in replacement for the real CommandChannel.js from the
  * University of Bristol AI+LP "ailp" framework. The real version polls a
  * live Prolog game server over HTTP (POST /commands, POST /results). This
  * page has no server behind it, so instead of polling a network endpoint,
  * `step()` pulls the next batch of commands from a pre-recorded array
  * (window.RECORDED_TICKS) captured from a real run of the coursework
  * solver. Every command handler below this file (in index.html) is
  * completely unmodified from the original — it has no idea its commands
  * are coming from a recording instead of a live server.
  */

var CommandChannel = (function ($) {

	var my = {};

	var active = false;
	var invocation = 0;
	var count = 0;
	var tickIndex = 0;

	var agent_by_id = {};
	var agents = [];

	var default_options = {
		interval: 2000,
		repeat: 9007199254740992
	};

	function step() {
		if (count < my.options.repeat) {
			count++;
			invocation++;
			var commands = (window.RECORDED_TICKS && tickIndex < window.RECORDED_TICKS.length)
				? window.RECORDED_TICKS[tickIndex++]
				: [];
			execute_commands(commands);
		} else {
			active = false;
		}
	}

	function execute_commands(commands) {
		commands = (commands || []).slice();
		commands.push(["god", "tick"]);
		for (var i = 0; i < commands.length; i++) {
			var cmd = commands[i];
			var id = cmd[0];
			var agent = agent_by_id[id];
			if (agent !== undefined) {
				var commandname = cmd[1];
				if (agent.commands[commandname] !== undefined) {
					var args = cmd.slice(2);
					agent.commands[commandname].call(agent, args);
				}
			}
		}

		if (window.onReplayTick) {
			window.onReplayTick(tickIndex, window.RECORDED_TICKS ? window.RECORDED_TICKS.length : 0);
		}

		if (window.RECORDED_TICKS && tickIndex >= window.RECORDED_TICKS.length) {
			active = false;
			if (window.onReplayDone) window.onReplayDone();
			return;
		}

		if (active) {
			setTimeout(step, my.options.interval);
		}
	}

	my.options = undefined;

	my.open = function (options) {
		my.options = $.extend({}, default_options, options);
		count = 0;
	};

	my.run = function (repeats) {
		my.options.repeat = repeats || 9007199254740992;
		count = 0;
		active = true;
		step();
	};

	my.pause = function () {
		active = false;
	};

	my.getInvocation = function () {
		return invocation;
	};

	my.Agent = function (agentId, commands, properties) {
		if (agent_by_id[agentId] !== undefined) {
			throw "Agent already exists: " + agentId;
		}
		this.id = agentId;
		this.commands = commands || {};
		this.properties = properties || {};
		agent_by_id[agentId] = this;
	};

	my.getAgent = function (agentId) {
		return agent_by_id[agentId];
	};

	my.resetAgents = function () {
		var god = agent_by_id["god"];
		if (god == undefined) {
			agent_by_id = {};
			agents = [];
		} else {
			agent_by_id = { "god": god };
			agents = [god];
		}
	};

	my.rewind = function () {
		tickIndex = 0;
		count = 0;
		invocation = 0;
		active = false;
	};

	return my;
}($));

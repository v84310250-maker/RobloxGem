--!strict

local HttpService = game:GetService("HttpService")
local Selection = game:GetService("Selection")
local ChangeHistoryService = game:GetService("ChangeHistoryService")

local toolbar = plugin:CreateToolbar("RobloxGem")
local openButton = toolbar:CreateButton("RobloxGemInspector", "Open the read-only RobloxGem inspector", "")
local builderToolbarButton = toolbar:CreateButton("RobloxGemBuilder", "Build an approved RobloxGem starter game in this place", "")
openButton.ClickableWhenViewportHidden = true
builderToolbarButton.ClickableWhenViewportHidden = true

local widgetInfo = DockWidgetPluginGuiInfo.new(
	Enum.InitialDockState.Float,
	false,
	false,
	760,
	620,
	480,
	360
)
local widget = plugin:CreateDockWidgetPluginGuiAsync("RobloxGemInspector", widgetInfo)
widget.Title = "RobloxGem — Read-only inspector"

local root = Instance.new("Frame")
root.Name = "Root"
root.Size = UDim2.fromScale(1, 1)
root.BackgroundColor3 = Color3.fromRGB(28, 27, 40)
root.BorderSizePixel = 0
root.Parent = widget

local padding = Instance.new("UIPadding")
padding.PaddingTop = UDim.new(0, 12)
padding.PaddingBottom = UDim.new(0, 12)
padding.PaddingLeft = UDim.new(0, 12)
padding.PaddingRight = UDim.new(0, 12)
padding.Parent = root

local layout = Instance.new("UIListLayout")
layout.Padding = UDim.new(0, 8)
layout.SortOrder = Enum.SortOrder.LayoutOrder
layout.Parent = root

local instructions = Instance.new("TextLabel")
instructions.Name = "Instructions"
instructions.LayoutOrder = 1
instructions.Size = UDim2.new(1, 0, 0, 42)
instructions.BackgroundTransparency = 1
instructions.Font = Enum.Font.SourceSans
instructions.Text = "Scans the current place without changing it. Copy the manifest into RobloxGem's Studio Inspector."
instructions.TextColor3 = Color3.fromRGB(220, 216, 235)
instructions.TextSize = 15
instructions.TextWrapped = true
instructions.TextXAlignment = Enum.TextXAlignment.Left
instructions.Parent = root

local scanButton = Instance.new("TextButton")
scanButton.Name = "ScanPlace"
scanButton.LayoutOrder = 2
scanButton.Size = UDim2.new(1, 0, 0, 34)
scanButton.BackgroundColor3 = Color3.fromRGB(128, 99, 202)
scanButton.BorderSizePixel = 0
scanButton.Font = Enum.Font.SourceSansSemibold
scanButton.Text = "Scan current place"
scanButton.TextColor3 = Color3.new(1, 1, 1)
scanButton.TextSize = 15
scanButton.Parent = root

local status = Instance.new("TextLabel")
status.Name = "Status"
status.LayoutOrder = 3
status.Size = UDim2.new(1, 0, 0, 22)
status.BackgroundTransparency = 1
status.Font = Enum.Font.SourceSans
status.Text = "Read-only. No network access, source-code reads, or place edits."
status.TextColor3 = Color3.fromRGB(171, 168, 188)
status.TextSize = 13
status.TextXAlignment = Enum.TextXAlignment.Left
status.Parent = root

local manifestBox = Instance.new("TextBox")
manifestBox.Name = "Manifest"
manifestBox.LayoutOrder = 4
manifestBox.Size = UDim2.new(1, 0, 1, -122)
manifestBox.BackgroundColor3 = Color3.fromRGB(19, 19, 29)
manifestBox.BorderSizePixel = 0
manifestBox.ClearTextOnFocus = false
manifestBox.Font = Enum.Font.Code
manifestBox.MultiLine = true
manifestBox.Text = "Select Scan current place to create a manifest."
manifestBox.TextColor3 = Color3.fromRGB(226, 222, 241)
manifestBox.TextSize = 13
manifestBox.TextWrapped = false
manifestBox.TextXAlignment = Enum.TextXAlignment.Left
manifestBox.TextYAlignment = Enum.TextYAlignment.Top
manifestBox.Parent = root

local textPadding = Instance.new("UIPadding")
textPadding.PaddingTop = UDim.new(0, 8)
textPadding.PaddingBottom = UDim.new(0, 8)
textPadding.PaddingLeft = UDim.new(0, 8)
textPadding.PaddingRight = UDim.new(0, 8)
textPadding.Parent = manifestBox

local function safeAttributeValue(value: any): any
	local valueType = typeof(value)
	if valueType == "string" then
		if #value > 256 then
			return "[omitted: long string]"
		end
		return value
	end
	if valueType == "number" or valueType == "boolean" then
		return value
	end
	if valueType == "Vector3" then
		return { x = value.X, y = value.Y, z = value.Z }
	end
	if valueType == "Color3" then
		return { r = value.R, g = value.G, b = value.B }
	end
	if valueType == "EnumItem" then
		return tostring(value)
	end
	return nil
end

local function readAttributes(instance: Instance): { [string]: any }
	local attributes: { [string]: any } = {}
	local names: { string } = {}
	for name in pairs(instance:GetAttributes()) do
		table.insert(names, name)
	end
	table.sort(names)
	for index, name in ipairs(names) do
		if index > 32 then
			break
		end
		local value = instance:GetAttribute(name)
		local safeValue = safeAttributeValue(value)
		if safeValue ~= nil then
			attributes[name] = safeValue
		end
		if index == 32 and #names > 32 then
			attributes["_moreAttributesOmitted"] = #names - 32
		end
	end
	return attributes
end

local function inspectInstance(instance: Instance): { [string]: any }
	local record: { [string]: any } = {
		name = instance.Name,
		className = instance.ClassName,
		path = instance:GetFullName(),
		attributes = readAttributes(instance),
	}

	if instance:IsA("BasePart") then
		record.anchored = instance.Anchored
		record.canCollide = instance.CanCollide
		record.position = {
			x = instance.Position.X,
			y = instance.Position.Y,
			z = instance.Position.Z,
		}
		record.size = {
			x = instance.Size.X,
			y = instance.Size.Y,
			z = instance.Size.Z,
		}
		record.color = {
			r = instance.Color.R,
			g = instance.Color.G,
			b = instance.Color.B,
		}
		record.material = instance.Material.Name
		record.transparency = instance.Transparency
	end

	return record
end

local function scanPlace(): { [string]: any }
	local instances: { [number]: { [string]: any } } = {}
	local classCounts: { [string]: number } = {}
	local duplicatePaths: { [string]: { string } } = {}
	local nameCounts: { [string]: { string } } = {}
	local descendants = game:GetDescendants()
	if #descendants > 20000 then
		error("This place has more than 20,000 descendants. Use a smaller test place for this first-stage inspector.")
	end

	for _, instance in ipairs(descendants) do
		local record = inspectInstance(instance)
		table.insert(instances, record)
		classCounts[record.className] = (classCounts[record.className] or 0) + 1
		nameCounts[record.name] = nameCounts[record.name] or {}
		table.insert(nameCounts[record.name], record.path)
	end

	for name, paths in pairs(nameCounts) do
		if #paths > 1 then
			duplicatePaths[name] = paths
		end
	end

	local serviceNames = {
		"Workspace",
		"ServerScriptService",
		"ServerStorage",
		"ReplicatedStorage",
		"StarterGui",
		"StarterPlayer",
		"Lighting",
		"SoundService",
		"Teams",
	}
	local services: { [string]: number } = {}
	for _, name in ipairs(serviceNames) do
		local service = game:FindService(name)
		if service then
			services[name] = #service:GetChildren()
		end
	end

	return {
		schemaVersion = 1,
		placeName = game.Name,
		placeId = game.PlaceId,
		createdAt = DateTime.now():ToIsoDate(),
		instanceCount = #instances,
		classCounts = classCounts,
		serviceChildCounts = services,
		duplicateNames = duplicatePaths,
		instances = instances,
		selectedPaths = (function()
			local paths: { string } = {}
			for _, selected in ipairs(Selection:Get()) do
				table.insert(paths, selected:GetFullName())
			end
			return paths
		end)(),
	}
end

local function runScan()
	scanButton.Active = false
	scanButton.Text = "Scanning..."
	status.Text = "Reading the current place. Nothing is being changed or uploaded."
	local success, result = pcall(scanPlace)
	if success then
		local encoded = HttpService:JSONEncode(result)
		manifestBox.Text = encoded
		status.Text = string.format("Read %d instances. Select the JSON, copy it, then paste it into RobloxGem.", result.instanceCount)
	else
		status.Text = "Scan failed: " .. tostring(result)
	end
	scanButton.Text = "Scan current place"
	scanButton.Active = true
end

openButton.Click:Connect(function()
	widget.Enabled = not widget.Enabled
	if widget.Enabled then
		task.defer(runScan)
	end
end)

scanButton.Activated:Connect(runScan)

local builderInfo = DockWidgetPluginGuiInfo.new(
	Enum.InitialDockState.Float,
	false,
	false,
	760,
	700,
	560,
	680
)
local builderWidget = plugin:CreateDockWidgetPluginGuiAsync("RobloxGemStudioBuilder", builderInfo)
builderWidget.Title = "RobloxGem — Studio Builder"

local builderRoot = Instance.new("Frame")
builderRoot.Name = "BuilderRoot"
builderRoot.Size = UDim2.fromScale(1, 1)
builderRoot.BackgroundColor3 = Color3.fromRGB(28, 27, 40)
builderRoot.BorderSizePixel = 0
builderRoot.Parent = builderWidget

local builderPadding = Instance.new("UIPadding")
builderPadding.PaddingTop = UDim.new(0, 12)
builderPadding.PaddingBottom = UDim.new(0, 12)
builderPadding.PaddingLeft = UDim.new(0, 12)
builderPadding.PaddingRight = UDim.new(0, 12)
builderPadding.Parent = builderRoot

local builderLayout = Instance.new("UIListLayout")
builderLayout.Padding = UDim.new(0, 8)
builderLayout.SortOrder = Enum.SortOrder.LayoutOrder
builderLayout.Parent = builderRoot

local builderIntro = Instance.new("TextLabel")
builderIntro.Name = "BuilderInstructions"
builderIntro.LayoutOrder = 1
builderIntro.Size = UDim2.new(1, 0, 0, 48)
builderIntro.BackgroundTransparency = 1
builderIntro.Font = Enum.Font.SourceSans
builderIntro.Text = "Paste a RobloxGem plan, review the exact changes, then approve the build. Only the supported Fighter Runner starter is applied; plan text never executes as code."
builderIntro.TextColor3 = Color3.fromRGB(220, 216, 235)
builderIntro.TextSize = 15
builderIntro.TextWrapped = true
builderIntro.TextXAlignment = Enum.TextXAlignment.Left
builderIntro.Parent = builderRoot

local blueprintInput = Instance.new("TextBox")
blueprintInput.Name = "BlueprintInput"
blueprintInput.LayoutOrder = 2
blueprintInput.Size = UDim2.new(1, 0, 0, 210)
blueprintInput.BackgroundColor3 = Color3.fromRGB(19, 19, 29)
blueprintInput.BorderSizePixel = 0
blueprintInput.ClearTextOnFocus = false
blueprintInput.Font = Enum.Font.Code
blueprintInput.MultiLine = true
blueprintInput.PlaceholderText = "Paste the copied RobloxGem starter plan here."
blueprintInput.Text = ""
blueprintInput.TextColor3 = Color3.fromRGB(226, 222, 241)
blueprintInput.TextSize = 13
blueprintInput.TextWrapped = false
blueprintInput.TextXAlignment = Enum.TextXAlignment.Left
blueprintInput.TextYAlignment = Enum.TextYAlignment.Top
blueprintInput.Parent = builderRoot

local blueprintPadding = Instance.new("UIPadding")
blueprintPadding.PaddingTop = UDim.new(0, 8)
blueprintPadding.PaddingBottom = UDim.new(0, 8)
blueprintPadding.PaddingLeft = UDim.new(0, 8)
blueprintPadding.PaddingRight = UDim.new(0, 8)
blueprintPadding.Parent = blueprintInput

local reviewButton = Instance.new("TextButton")
reviewButton.Name = "ReviewBlueprint"
reviewButton.LayoutOrder = 3
reviewButton.Size = UDim2.new(1, 0, 0, 34)
reviewButton.BackgroundColor3 = Color3.fromRGB(83, 72, 111)
reviewButton.BorderSizePixel = 0
reviewButton.Font = Enum.Font.SourceSansSemibold
reviewButton.Text = "Review proposed build"
reviewButton.TextColor3 = Color3.new(1, 1, 1)
reviewButton.TextSize = 15
reviewButton.Parent = builderRoot

local buildPreview = Instance.new("TextLabel")
buildPreview.Name = "BuildPreview"
buildPreview.LayoutOrder = 4
buildPreview.Size = UDim2.new(1, 0, 0, 220)
buildPreview.BackgroundColor3 = Color3.fromRGB(21, 20, 31)
buildPreview.BorderSizePixel = 0
buildPreview.Font = Enum.Font.SourceSans
buildPreview.Text = "No plan reviewed yet. Review does not modify the place."
buildPreview.TextColor3 = Color3.fromRGB(190, 186, 206)
buildPreview.TextSize = 14
buildPreview.TextWrapped = true
buildPreview.TextXAlignment = Enum.TextXAlignment.Left
buildPreview.TextYAlignment = Enum.TextYAlignment.Top
buildPreview.Parent = builderRoot

local previewPadding = Instance.new("UIPadding")
previewPadding.PaddingTop = UDim.new(0, 9)
previewPadding.PaddingBottom = UDim.new(0, 9)
previewPadding.PaddingLeft = UDim.new(0, 9)
previewPadding.PaddingRight = UDim.new(0, 9)
previewPadding.Parent = buildPreview

local applyButton = Instance.new("TextButton")
applyButton.Name = "BuildApprovedGame"
applyButton.LayoutOrder = 5
applyButton.Size = UDim2.new(1, 0, 0, 38)
applyButton.BackgroundColor3 = Color3.fromRGB(128, 99, 202)
applyButton.BorderSizePixel = 0
applyButton.Font = Enum.Font.SourceSansSemibold
applyButton.Text = "Build approved game in Studio"
applyButton.TextColor3 = Color3.new(1, 1, 1)
applyButton.TextSize = 15
applyButton.Active = false
applyButton.AutoButtonColor = false
applyButton.Parent = builderRoot

local builderStatus = Instance.new("TextLabel")
builderStatus.Name = "BuilderStatus"
builderStatus.LayoutOrder = 6
builderStatus.Size = UDim2.new(1, 0, 0, 36)
builderStatus.BackgroundTransparency = 1
builderStatus.Font = Enum.Font.SourceSans
builderStatus.Text = "Nothing has been changed. Studio Undo can revert the labeled build as one action."
builderStatus.TextColor3 = Color3.fromRGB(171, 168, 188)
builderStatus.TextSize = 13
builderStatus.TextWrapped = true
builderStatus.TextXAlignment = Enum.TextXAlignment.Left
builderStatus.Parent = builderRoot

local activeBlueprint: { [string]: any }? = nil

local function safeObjectName(value: string): string
	local cleaned = string.gsub(value, "[^%w_]", "")
	cleaned = string.sub(cleaned, 1, 40)
	if cleaned == "" then
		cleaned = "FighterRunner"
	end
	if string.match(cleaned, "^%d") then
		cleaned = "Game_" .. cleaned
	end
	return "RobloxGem_" .. cleaned
end

local function uniqueChildName(parent: Instance, baseName: string): string
	local candidate = baseName
	local suffix = 2
	while parent:FindFirstChild(candidate) do
		candidate = string.format("%s_%d", baseName, suffix)
		suffix += 1
	end
	return candidate
end

local function makePart(
	parent: Instance,
	name: string,
	size: Vector3,
	position: Vector3,
	color: Color3,
	material: Enum.Material,
	partClass: string?
): BasePart
	local part = if partClass == "SpawnLocation" then Instance.new("SpawnLocation") else Instance.new("Part")
	part.Name = name
	part.Size = size
	part.Position = position
	part.Anchored = true
	part.CanCollide = true
	part.CanTouch = true
	part.Color = color
	part.Material = material
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Parent = parent
	return part
end

local function addFolder(parent: Instance, name: string): Folder
	local folder = Instance.new("Folder")
	folder.Name = name
	folder.Parent = parent
	return folder
end

local function createFighterRunner(blueprint: { [string]: any }): (boolean, string)
	local modelName = blueprint.modelName
	local serverScriptName = blueprint.serverScriptName
	if typeof(modelName) ~= "string" or typeof(serverScriptName) ~= "string" then
		return false, "The reviewed build names are missing. Review the plan again."
	end
	if workspace:FindFirstChild(modelName) or game:GetService("ServerScriptService"):FindFirstChild(serverScriptName) then
		return false, "A reviewed object name now exists. Review the plan again to avoid overwriting it."
	end
	local model = Instance.new("Model")
	model.Name = modelName

	local track = addFolder(model, "Track")
	local checkpoints = addFolder(model, "Checkpoints")
	local pickups = addFolder(model, "Pickups")
	local targets = addFolder(model, "Targets")
	local spawn = makePart(
		track,
		"RunnerSpawn",
		Vector3.new(20, 1, 20),
		Vector3.new(0, 1, 0),
		Color3.fromRGB(101, 202, 161),
		Enum.Material.SmoothPlastic,
		"SpawnLocation"
	)
	if spawn:IsA("SpawnLocation") then
		spawn.Neutral = true
		spawn.Duration = 0
	end

	local laneColor = Color3.fromRGB(117, 92, 161)
	for index = 1, 12 do
		local z = -18 * index
		makePart(track, string.format("Lane_%02d", index), Vector3.new(20, 1, 18), Vector3.new(0, 0, z), laneColor, Enum.Material.Slate)
		if index % 3 == 2 then
			makePart(track, string.format("JumpBarrier_%02d", index), Vector3.new(12, 2, 1), Vector3.new(0, 1.5, z), Color3.fromRGB(232, 111, 121), Enum.Material.Neon)
		end
		if index % 3 == 0 then
			local checkpoint = makePart(checkpoints, string.format("Checkpoint_%d", index / 3), Vector3.new(18, 0.4, 4), Vector3.new(0, 0.72, z), Color3.fromRGB(118, 227, 181), Enum.Material.Neon)
			checkpoint.CanCollide = false
		end
		if index % 2 == 0 then
			local coin = makePart(pickups, string.format("Coin_%02d", index / 2), Vector3.new(2, 2, 2), Vector3.new(if index % 4 == 0 then 3 else -3, 2.4, z), Color3.fromRGB(255, 213, 104), Enum.Material.Neon)
			if coin:IsA("Part") then
				coin.Shape = Enum.PartType.Ball
			end
			coin.CanCollide = false
		end
		if index == 4 or index == 8 or index == 11 then
			local target = makePart(targets, string.format("TrainingTarget_%d", index), Vector3.new(3, 3, 3), Vector3.new(6, 2, z), Color3.fromRGB(242, 132, 112), Enum.Material.Neon)
			if target:IsA("Part") then
				target.Shape = Enum.PartType.Ball
			end
			target.CanCollide = false
			local prompt = Instance.new("ProximityPrompt")
			prompt.ActionText = "Strike"
			prompt.ObjectText = "Training target"
			prompt.MaxActivationDistance = 10
			prompt.HoldDuration = 0
			prompt.RequiresLineOfSight = false
			prompt.Parent = target
		end
	end

	makePart(track, "LeftRail", Vector3.new(1, 4, 226), Vector3.new(-10.5, 2, -108), Color3.fromRGB(85, 68, 124), Enum.Material.SmoothPlastic)
	makePart(track, "RightRail", Vector3.new(1, 4, 226), Vector3.new(10.5, 2, -108), Color3.fromRGB(85, 68, 124), Enum.Material.SmoothPlastic)
	makePart(track, "FinishPad", Vector3.new(20, 1, 12), Vector3.new(0, 0, -228), Color3.fromRGB(95, 205, 255), Enum.Material.Neon)

	local gameLoopSource = [=[
--!strict

local Players = game:GetService("Players")
local modelInstance = workspace:WaitForChild("MODEL_NAME")
if not modelInstance:IsA("Model") then
	error("RobloxGem Fighter Runner model is missing.")
end
local model: Model = modelInstance
local trackInstance = model:WaitForChild("Track")
local checkpointInstance = model:WaitForChild("Checkpoints")
local pickupInstance = model:WaitForChild("Pickups")
local targetInstance = model:WaitForChild("Targets")
assert(trackInstance:IsA("Folder") and checkpointInstance:IsA("Folder") and pickupInstance:IsA("Folder") and targetInstance:IsA("Folder"))
local track: Folder = trackInstance
local checkpoints: Folder = checkpointInstance
local pickups: Folder = pickupInstance
local targets: Folder = targetInstance
local spawnInstance = track:WaitForChild("RunnerSpawn")
local finishInstance = track:WaitForChild("FinishPad")
assert(spawnInstance:IsA("BasePart") and finishInstance:IsA("BasePart"))
local spawn: BasePart = spawnInstance
local finish: BasePart = finishInstance

type PlayerSet = { [number]: boolean }
local collectedCoins: { [BasePart]: PlayerSet } = {}
local struckTargets: { [BasePart]: PlayerSet } = {}
local finishCooldown: { [number]: boolean } = {}

local function getStat(player: Player, statName: string): IntValue?
	local leaderstats = player:FindFirstChild("leaderstats")
	if not leaderstats or not leaderstats:IsA("Folder") then
		return nil
	end
	local value = leaderstats:FindFirstChild(statName)
	if not value or not value:IsA("IntValue") then
		return nil
	end
	return value
end

local function createPlayerStats(player: Player)
	if player:FindFirstChild("leaderstats") then
		return
	end
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	leaderstats.Parent = player
	for _, name in ipairs({ "Coins", "TargetsHit", "Wins" }) do
		local value = Instance.new("IntValue")
		value.Name = name
		value.Value = 0
		value.Parent = leaderstats
	end
end

local function moveToSavedCheckpoint(player: Player, character: Model)
	local root = character:WaitForChild("HumanoidRootPart", 10)
	if not root or not root:IsA("BasePart") then
		return
	end
	local checkpointIndex = player:GetAttribute("RGCheckpoint")
	local destination: BasePart = spawn
	if typeof(checkpointIndex) == "number" then
		local checkpoint = checkpoints:FindFirstChild("Checkpoint_" .. tostring(checkpointIndex))
		if checkpoint and checkpoint:IsA("BasePart") then
			destination = checkpoint
		end
	end
	character:PivotTo(destination.CFrame + Vector3.new(0, 4, 0))
end

local function setupPlayer(player: Player)
	createPlayerStats(player)
	player.CharacterAdded:Connect(function(character)
		moveToSavedCheckpoint(player, character)
	end)
	local character = player.Character
	if character then
		task.defer(moveToSavedCheckpoint, player, character)
	end
end

for _, player in ipairs(Players:GetPlayers()) do
	setupPlayer(player)
end
Players.PlayerAdded:Connect(setupPlayer)

local function playerFromHit(hit: BasePart): Player?
	local character = hit:FindFirstAncestorOfClass("Model")
	return character and Players:GetPlayerFromCharacter(character)
end

for _, coin in ipairs(pickups:GetChildren()) do
	if coin:IsA("BasePart") then
		local coinPart: BasePart = coin
		coinPart.Touched:Connect(function(hit: BasePart)
			local player = playerFromHit(hit)
			if not player then
				return
			end
			local coins = getStat(player, "Coins")
			local character = player.Character
			local root = character and character:FindFirstChild("HumanoidRootPart")
			if not coins or not root or not root:IsA("BasePart") or (root.Position - coinPart.Position).Magnitude > 12 then
				return
			end
			collectedCoins[coinPart] = collectedCoins[coinPart] or {}
			if collectedCoins[coinPart][player.UserId] then
				return
			end
			collectedCoins[coinPart][player.UserId] = true
			coins.Value += 1
		end)
	end
end

for _, checkpoint in ipairs(checkpoints:GetChildren()) do
	if checkpoint:IsA("BasePart") then
		local checkpointPart: BasePart = checkpoint
		checkpointPart.Touched:Connect(function(hit: BasePart)
			local player = playerFromHit(hit)
			local character = player and player.Character
			local root = character and character:FindFirstChild("HumanoidRootPart")
			local index = tonumber(string.match(checkpointPart.Name, "%d+"))
			if player and root and root:IsA("BasePart") and index and (root.Position - checkpointPart.Position).Magnitude <= 12 then
				player:SetAttribute("RGCheckpoint", index)
			end
		end)
	end
end

for _, target in ipairs(targets:GetChildren()) do
	local prompt = target:FindFirstChildOfClass("ProximityPrompt")
	if target:IsA("BasePart") and prompt then
		local targetPart: BasePart = target
		prompt.Triggered:Connect(function(player: Player)
			local character = player.Character
			local root = character and character:FindFirstChild("HumanoidRootPart")
			local hits = getStat(player, "TargetsHit")
			if not root or not root:IsA("BasePart") or not hits or (root.Position - targetPart.Position).Magnitude > 12 then
				return
			end
			struckTargets[targetPart] = struckTargets[targetPart] or {}
			if struckTargets[targetPart][player.UserId] then
				return
			end
			struckTargets[targetPart][player.UserId] = true
			hits.Value += 1
			targetPart.Color = Color3.fromRGB(105, 224, 169)
		end)
	end
end

finish.Touched:Connect(function(hit: BasePart)
	local player = playerFromHit(hit)
	if not player then
		return
	end
	local wins = getStat(player, "Wins")
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart")
	if not wins or not root or not root:IsA("BasePart") or (root.Position - finish.Position).Magnitude > 12 or finishCooldown[player.UserId] then
		return
	end
	finishCooldown[player.UserId] = true
	wins.Value += 1
	player:SetAttribute("RGCheckpoint", nil)
	if character then
		character:PivotTo(spawn.CFrame + Vector3.new(0, 4, 0))
	end
	task.delay(3, function()
		finishCooldown[player.UserId] = nil
	end)
end)
]=]

	local serverScript = Instance.new("Script")
serverScript.Name = serverScriptName
	serverScript.Source = string.gsub(gameLoopSource, "MODEL_NAME", string.format("%q", modelName))

	local success, failure = pcall(function()
		model.Parent = workspace
		serverScript.Parent = game:GetService("ServerScriptService")
	end)
	if not success then
		model:Destroy()
		serverScript:Destroy()
		return false, tostring(failure)
	end

	return true, modelName
end

reviewButton.Activated:Connect(function()
	activeBlueprint = nil
	applyButton.Active = false
	applyButton.AutoButtonColor = false
	local success, result = pcall(function()
		local decoded = HttpService:JSONDecode(blueprintInput.Text)
		if typeof(decoded) ~= "table" or decoded.schemaVersion ~= 1 then
			error("Unsupported plan format. Copy a current RobloxGem starter plan.")
		end
		if decoded.gameType ~= "Fighter Runner" then
			error("This Studio Builder currently supports Fighter Runner plans only.")
		end
		if typeof(decoded.title) ~= "string" or #decoded.title < 1 or #decoded.title > 64 then
			error("The plan title must be between 1 and 64 characters.")
		end
		if typeof(decoded.concept) ~= "string" or #decoded.concept > 2000 then
			error("The game description is too long or invalid.")
		end
		if typeof(decoded.coreLoop) ~= "string" or #decoded.coreLoop > 500 then
			error("The plan's core loop is invalid.")
		end
		return decoded
	end)
	if not success then
		buildPreview.Text = "Plan not accepted: " .. tostring(result)
		builderStatus.Text = "Nothing was changed. Paste a valid supported plan and review again."
		return
	end

	activeBlueprint = result
	activeBlueprint.modelName = uniqueChildName(workspace, safeObjectName(activeBlueprint.title))
	activeBlueprint.serverScriptName = uniqueChildName(game:GetService("ServerScriptService"), "RobloxGemFighterRunnerGameLoop")
	buildPreview.Text = string.format(
		"PROPOSED CHANGES — nothing has changed yet\n%s — Fighter Runner\n\n%s\n\nWorkspace.%s (Model)\n  Track (Folder): RunnerSpawn (SpawnLocation), Lane_01–Lane_12, JumpBarrier_02/05/08/11, LeftRail, RightRail, FinishPad\n  Checkpoints (Folder): Checkpoint_1–Checkpoint_4\n  Pickups (Folder): Coin_01–Coin_06\n  Targets (Folder): TrainingTarget_4/8/11, each with a ProximityPrompt\nServerScriptService.%s (Script, typed Luau)\n\nAdds 41 map instances and one server script. The script creates Coins, TargetsHit, and Wins leaderstats; checks player distance on touch/prompt events; grants each coin and target once per player; tracks checkpoints for the current server session; and awards a win at the finish. Names are chosen now and will not be overwritten. No existing objects are deleted. Player data is not persisted.",
		activeBlueprint.title,
		activeBlueprint.coreLoop,
		activeBlueprint.modelName,
		activeBlueprint.serverScriptName
	)
	applyButton.Active = true
	applyButton.AutoButtonColor = true
	builderStatus.Text = "Review the proposed changes above. The place is still unchanged."
end)

applyButton.Activated:Connect(function()
	local blueprint = activeBlueprint
	if not blueprint then
		builderStatus.Text = "Review a supported plan before building."
		return
	end
	applyButton.Active = false
	applyButton.AutoButtonColor = false
	builderStatus.Text = "Building the approved Fighter Runner starter..."
	ChangeHistoryService:SetWaypoint("Before RobloxGem Fighter Runner Build")
	local success, result = createFighterRunner(blueprint)
	ChangeHistoryService:SetWaypoint("RobloxGem Fighter Runner Build")
	if success then
		builderStatus.Text = string.format("Built Workspace.%s and its server game-loop script. Use Studio Undo once to revert this labeled build.", result)
		buildPreview.Text ..= "\n\nBuild complete. Playtest in Studio; this plugin does not run or verify the game."
	else
		builderStatus.Text = "Build failed: " .. result .. ". Review the Output window; use Studio Undo if any partial change remains."
		applyButton.Active = true
		applyButton.AutoButtonColor = true
	end
end)

builderToolbarButton.Click:Connect(function()
	builderWidget.Enabled = not builderWidget.Enabled
end)

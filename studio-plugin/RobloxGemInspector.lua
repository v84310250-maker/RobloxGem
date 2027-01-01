--!strict

local HttpService = game:GetService("HttpService")
local Selection = game:GetService("Selection")

local toolbar = plugin:CreateToolbar("RobloxGem")
local openButton = toolbar:CreateButton("RobloxGemInspector", "Open the read-only RobloxGem inspector", "")
openButton.ClickableWhenViewportHidden = true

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

openButton.Click:Connect(function()
	widget.Enabled = not widget.Enabled
end)

scanButton.Activated:Connect(function()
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
end)
